import { createHash, randomInt, timingSafeEqual } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { sendEmail } from "@/lib/mailer"
import { rateLimit } from "@/lib/rate-limiter"
import { decryptSecret, encryptSecret } from "@/lib/secret-box"
import { generateTotpSecret, otpauthUri, verifyTotp } from "@/lib/totp"
import type { TwoFactorMethod, TwoFactorProblem } from "@/lib/two-factor"
import { securitySettingsService } from "@/services/security-settings.service"

const RESEND_MS = 60_000
const MAX_EMAIL_ATTEMPTS = 5
const CODE_WINDOW_MS = 10 * 60_000
const CODE_MAX_PER_WINDOW = 6

export interface TwoFactorUser {
  id: string
  name: string
  email: string
  role: string
  organizationId: string
  /** Every organization of the account: the strictest rule among them applies, since the login opens all. */
  memberships?: { organizationId: string; role: string }[]
}

export type TwoFactorResult = { ok: true } | { ok: false; method: TwoFactorMethod; problem: TwoFactorProblem }

const hashCode = (userId: string, code: string) => createHash("sha256").update(`${userId}:${code}`).digest("hex")

/** Way back in if the admin locked everyone out (e.g. required with a broken SMTP). */
const switchedOff = () => process.env.TWO_FACTOR_DISABLED === "true"

async function sendEmailCode(user: TwoFactorUser, minutes: number): Promise<boolean> {
  const now = Date.now()
  const current = await prisma.userTwoFactor.findUnique({ where: { userId: user.id } })
  // The one just sent is still good: don't flood the inbox on every click.
  if (current?.emailCodeHash && current.emailCodeSentAt && now - current.emailCodeSentAt.getTime() < RESEND_MS) return true

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
  const data = {
    emailCodeHash: hashCode(user.id, code),
    emailCodeExpiresAt: new Date(now + minutes * 60_000),
    emailCodeSentAt: new Date(now),
    emailCodeAttempts: 0,
  }
  await prisma.userTwoFactor.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data })

  const status = await sendEmail(
    user.organizationId,
    user.email,
    "Código de verificação",
    `Olá, ${user.name}.\n\nSeu código de verificação é ${code}. Ele vale por ${minutes} minuto(s).\n\nSe não foi você que tentou entrar, troque a sua senha.`,
    user.id
  )
  if (status === "SENT") return true
  await prisma.userTwoFactor.update({ where: { userId: user.id }, data: { emailCodeHash: null, emailCodeSentAt: null } })
  return false
}

export const twoFactorService = {
  /** Runs after the password was accepted. Passes straight through when the admin left it off. */
  async challenge(user: TwoFactorUser, code: string | undefined, wantEmail = false): Promise<TwoFactorResult> {
    const memberships = user.memberships ?? []
    const policies =
      memberships.length > 1
        ? await Promise.all(memberships.map(async (m) => ({ ...(await securitySettingsService.get(m.organizationId)), role: m.role })))
        : [{ ...(await securitySettingsService.getForUser(user.id)), role: user.role }]
    const enabled = policies.filter((p) => p.twoFactorEnabled)
    if (!enabled.length || switchedOff()) return { ok: true }
    const policy = enabled[0]

    const record = await prisma.userTwoFactor.findUnique({ where: { userId: user.id } })
    const enrolled = !!record?.enabledAt && !!record.secret
    const required = enrolled || enabled.some((p) => p.twoFactorRequiredAll || (p.twoFactorRequiredAdmins && p.role !== "USER"))
    if (!required) return { ok: true }

    const method: TwoFactorMethod = enrolled && !wantEmail ? "totp" : "email"
    const fail = (problem: TwoFactorProblem): TwoFactorResult => ({ ok: false, method, problem })

    if (!code) {
      if (method === "email" && !(await sendEmailCode(user, policy.twoFactorEmailCodeMinutes))) return fail("delivery")
      return fail("required")
    }

    const limited = await rateLimit(`two-factor:${user.id}`, CODE_WINDOW_MS, CODE_MAX_PER_WINDOW)
    if (!limited.allowed) return fail("blocked")

    if (enrolled) {
      const step = verifyTotp(decryptSecret(record.secret!), code, record.lastStep)
      if (step !== null) {
        // Conditional: two requests with the same code can't both pass.
        const used = await prisma.userTwoFactor.updateMany({
          where: { userId: user.id, OR: [{ lastStep: null }, { lastStep: { lt: step } }] },
          data: { lastStep: step },
        })
        return used.count === 1 ? { ok: true } : fail("invalid")
      }
    }

    if (
      record?.emailCodeHash &&
      record.emailCodeExpiresAt &&
      record.emailCodeExpiresAt.getTime() > Date.now() &&
      record.emailCodeAttempts < MAX_EMAIL_ATTEMPTS
    ) {
      if (timingSafeEqual(Buffer.from(record.emailCodeHash), Buffer.from(hashCode(user.id, code)))) {
        const used = await prisma.userTwoFactor.updateMany({
          where: { userId: user.id, emailCodeHash: record.emailCodeHash },
          data: { emailCodeHash: null, emailCodeSentAt: null },
        })
        return used.count === 1 ? { ok: true } : fail("invalid")
      }
      await prisma.userTwoFactor.update({ where: { userId: user.id }, data: { emailCodeAttempts: { increment: 1 } } })
    }
    return fail("invalid")
  },

  async status(userId: string): Promise<{ available: boolean; enabled: boolean }> {
    const [{ twoFactorEnabled }, record] = await Promise.all([
      securitySettingsService.getForUser(userId),
      prisma.userTwoFactor.findUnique({ where: { userId }, select: { enabledAt: true } }),
    ])
    return { available: twoFactorEnabled, enabled: !!record?.enabledAt }
  },

  /** New key, not active until a code from it is confirmed. */
  async startSetup(userId: string, email: string) {
    const current = await prisma.userTwoFactor.findUnique({ where: { userId }, select: { enabledAt: true } })
    if (current?.enabledAt) throw new Error("Desative a verificação atual antes de gerar uma nova chave")
    const secret = generateTotpSecret()
    const data = { secret: encryptSecret(secret), lastStep: null }
    await prisma.userTwoFactor.upsert({ where: { userId }, create: { userId, ...data }, update: data })
    return { secret, uri: otpauthUri(secret, email) }
  },

  async confirmSetup(userId: string, code: string): Promise<boolean> {
    const record = await prisma.userTwoFactor.findUnique({ where: { userId } })
    if (!record?.secret) return false
    const step = verifyTotp(decryptSecret(record.secret), code, null)
    if (step === null) return false
    await prisma.userTwoFactor.update({ where: { userId }, data: { enabledAt: new Date(), lastStep: step } })
    return true
  },

  async remove(userId: string): Promise<void> {
    await prisma.userTwoFactor.deleteMany({ where: { userId } })
  },
}
