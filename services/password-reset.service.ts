import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { rateLimit } from "@/lib/rate-limiter"
import { sendEmail } from "@/lib/mailer"
import { createResetToken, fillTemplate, hashResetToken, resetLink, textToEmailHtml } from "@/lib/password-reset"
import { securitySettingsService } from "@/services/security-settings.service"
import { passwordPolicyService } from "@/services/password-policy.service"
import { googleCalendarService } from "@/services/google-calendar.service"
import { messageRenderService, renderEmailFromContent } from "@/services/message-render.service"
import { messageTemplateService } from "@/services/message-template.service"
import type { BlockTree } from "@/lib/message-templates/block-types"
import { auditService } from "@/services/audit.service"

const HOUR_MS = 60 * 60 * 1000
export const INVALID_LINK_MESSAGE = "Link inválido ou expirado. Peça um novo em “Esqueci minha senha”."

async function findActiveUser(email: string) {
  const lower = email.toLowerCase()
  const user =
    (await prisma.user.findUnique({ where: { email } })) ??
    (email === lower ? null : await prisma.user.findUnique({ where: { email: lower } }))
  return user && user.status && !user.deletedAt ? user : null
}

/** The unused, unexpired token of an active user, or null. */
async function findValidToken(token: string) {
  if (!token || token.length > 100) return null
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashResetToken(token) },
    include: { user: true },
  })
  if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) return null
  return row.user.status && !row.user.deletedAt ? row : null
}

/**
 * The linked message template filled with `vars`; null when none is linked or it can't be used, and the
 * caller sends the plain text. `link`, when given, is in the result even if the template left it out.
 */
async function fromTemplate(templateId: string, organizationId: string, vars: Record<string, string>, link?: string) {
  const template = templateId ? await messageTemplateService.getById(templateId, organizationId) : null
  if (!template?.isActive || template.channel !== "EMAIL") return null
  const email = renderEmailFromContent(
    template.subject,
    (template.content ?? []) as unknown as BlockTree,
    { ...(await messageRenderService.baseVars(organizationId)), ...vars },
    undefined,
    { emailWidth: template.emailWidth }
  )
  if (!link) return email
  return {
    subject: email.subject,
    html: email.html.includes(link) ? email.html : `${email.html}${textToEmailHtml(link, link)}`,
    text: email.text.includes(link) ? email.text : `${email.text}\n\n${link}`,
  }
}

export const passwordResetService = {
  /** Per source IP. Separate from `sendLink` so only this one is reported back to the visitor. */
  async allowRequestFromIp(ip: string): Promise<boolean> {
    const { resetMaxPerIpPerHour } = await securitySettingsService.get()
    return (await rateLimit(`password-reset-ip:${ip}`, HOUR_MS, resetMaxPerIpPerHour)).allowed
  },

  /**
   * Creates the link and e-mails it, silently doing nothing for unknown, inactive or over-limit
   * addresses. Callers run it after the response so its duration reveals nothing either.
   */
  async sendLink(email: string): Promise<void> {
    const policy = await securitySettingsService.getForEmail(email)
    if (!policy.forgotPasswordEnabled) return

    const key = email.trim().toLowerCase()
    if (policy.resetCooldownSeconds > 0) {
      const cooldown = await rateLimit(`password-reset-cooldown:${key}`, policy.resetCooldownSeconds * 1000, 1)
      if (!cooldown.allowed) return
    }
    if (!(await rateLimit(`password-reset-email:${key}`, HOUR_MS, policy.resetMaxPerEmailPerHour)).allowed) return

    const user = await findActiveUser(email.trim())
    if (!user) return

    // Never built from the request's Host header: that would let the requester choose the domain.
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL
    if (!baseUrl) {
      logger.error("Password reset e-mail not sent: NEXT_PUBLIC_APP_URL is not set")
      return
    }

    const { token, hash } = createResetToken()
    const now = new Date()
    await prisma.$transaction([
      // A new link cancels the previous ones; old rows are of no further use.
      prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
      prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hash,
          expiresAt: new Date(now.getTime() + policy.resetTokenTtlMinutes * 60_000),
        },
      }),
    ])

    const link = resetLink(baseUrl, token)
    const vars = { nome: user.name, link, minutos: String(policy.resetTokenTtlMinutes) }
    // The link is what the e-mail is for: an admin's custom text without it still gets it.
    const template = policy.resetEmailBody.includes("{{link}}")
      ? policy.resetEmailBody
      : `${policy.resetEmailBody}\n\n{{link}}`
    const text = fillTemplate(template, vars)
    const message = (await fromTemplate(policy.resetTemplateId, user.organizationId, { ...vars, recipientName: user.name, recipientEmail: user.email }, link)) ?? {
      subject: fillTemplate(policy.resetEmailSubject, vars),
      text,
      html: textToEmailHtml(text, link),
    }
    await sendEmail(user.organizationId, user.email, message.subject, message.text, user.id, { html: message.html })
  },

  async isTokenValid(token: string): Promise<boolean> {
    const row = await findValidToken(token)
    return !!row && (await securitySettingsService.get(row.user.organizationId)).forgotPasswordEnabled
  },

  async complete(
    token: string,
    newPassword: string
  ): Promise<{ success: true; userId: string } | { success: false; error: string }> {
    const found = await findValidToken(token)
    const policy = found && (await securitySettingsService.get(found.user.organizationId))
    const row = policy?.forgotPasswordEnabled ? found : null
    if (!row || !policy) return { success: false, error: INVALID_LINK_MESSAGE }

    const problem = await passwordPolicyService.problem(row.user, newPassword)
    if (problem) return { success: false, error: problem }

    // Claims the token in one statement: two requests with the same link can't both get through.
    const claimed = await prisma.passwordResetToken.updateMany({
      where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    })
    if (claimed.count !== 1) return { success: false, error: INVALID_LINK_MESSAGE }

    await passwordPolicyService.apply(row.user, newPassword)
    if (policy.resetDisconnectGoogle) await googleCalendarService.disconnect(row.userId)
    await auditService.log({
      action: "RESET_PASSWORD",
      entity: "User",
      entityId: row.userId,
      organizationId: row.user.organizationId,
      userId: row.userId,
      newData: { via: "forgot-password" },
      notify: false,
    })
    return { success: true, userId: row.userId }
  },

  /** "Your password was changed" notice, when the admin left it on. */
  async sendChangedNotice(userId: string): Promise<void> {
    const policy = await securitySettingsService.getForUser(userId)
    if (!policy.resetNotifyOnChange) return
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) return
    const vars = {
      nome: user.name,
      data: new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      }).format(new Date()),
    }
    const text = fillTemplate(policy.changedEmailBody, vars)
    const message = (await fromTemplate(policy.changedTemplateId, user.organizationId, { ...vars, recipientName: user.name, recipientEmail: user.email })) ?? {
      subject: fillTemplate(policy.changedEmailSubject, vars),
      text,
      html: textToEmailHtml(text),
    }
    await sendEmail(user.organizationId, user.email, message.subject, message.text, user.id, { html: message.html })
  },

  /** What would keep the link from arriving, for the security tab. */
  async deliveryProblems(organizationId: string): Promise<string[]> {
    const problems: string[] = []
    const email = await prisma.emailSettings.findUnique({ where: { organizationId }, select: { enabled: true } })
    if (!email?.enabled) {
      problems.push("O envio de e-mail (SMTP) desta organização não está configurado ou está desativado.")
    }
    if (!process.env.NEXT_PUBLIC_APP_URL) {
      problems.push("A variável NEXT_PUBLIC_APP_URL não está definida no servidor; o link não pode ser montado.")
    }
    return problems
  },
}
