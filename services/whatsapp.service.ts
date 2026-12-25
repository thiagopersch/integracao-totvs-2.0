import { getIntegrationConfig } from "@/lib/integration-config"
import { logger } from "@/lib/logger"
import { interpolate } from "@/lib/message-templates/interpolate"
import type { MessageTemplateEvent } from "@/lib/message-templates/events"
import type { TemplateVars } from "@/lib/message-templates/vars-builder"
import { prisma } from "@/lib/prisma"
import { decryptSecret, encryptSecret } from "@/lib/secret-box"
import { buildPayload, callCloudApi, normalizePhone } from "@/lib/whatsapp/cloud"
import { messageRenderService } from "@/services/message-render.service"
import { messageTemplateService } from "@/services/message-template.service"
import type { WhatsAppSettings } from "@/generated/prisma/client"

export type WhatsAppSettingsInput = {
  enabled: boolean
  phoneNumberId: string
  /** Absent keeps the stored one. */
  accessToken?: string
  templateName: string | null
  templateLanguage: string
  sendToClient: boolean
  alertPhone: string | null
}

const get = (organizationId: string) => prisma.whatsAppSettings.findUnique({ where: { organizationId } })

/** Sends one message and records it in the activity log, next to the e-mails. */
async function deliver(settings: WhatsAppSettings, to: string, text: string, context: { userId?: string; clientId?: string; subject: string }) {
  const log = { organizationId: settings.organizationId, userId: context.userId, clientId: context.clientId, to: `WhatsApp +${to}`, subject: context.subject }
  try {
    const { timeoutMs } = await getIntegrationConfig(settings.organizationId, "SMTP")
    const template = settings.templateName ? { name: settings.templateName, language: settings.templateLanguage } : null
    await callCloudApi({
      phoneNumberId: settings.phoneNumberId,
      token: decryptSecret(settings.accessToken),
      payload: buildPayload(to, text, template),
      timeoutMs,
    })
    await prisma.emailLog.create({ data: { ...log, status: "SENT" } })
  } catch (error) {
    const message = (error as Error).message
    logger.error("Falha ao enviar WhatsApp", { error: message })
    await prisma.emailLog.create({ data: { ...log, status: "FAILED", error: message } })
    throw error
  }
}

export const whatsappService = {
  get,

  async save(organizationId: string, input: WhatsAppSettingsInput) {
    const { accessToken, ...rest } = input
    const token = accessToken ? encryptSecret(accessToken) : undefined
    const existing = await get(organizationId)
    if (!existing && !token) throw new Error("Informe o token de acesso")
    return existing
      ? prisma.whatsAppSettings.update({ where: { organizationId }, data: { ...rest, ...(token ? { accessToken: token } : {}) } })
      : prisma.whatsAppSettings.create({ data: { ...rest, accessToken: token!, organizationId } })
  },

  async sendTest(organizationId: string, phone: string, userId: string) {
    const settings = await get(organizationId)
    if (!settings) throw new Error("Salve a configuração antes de testar")
    const to = normalizePhone(phone)
    if (!to) throw new Error("Número inválido: informe DDD e número")
    await deliver(settings, to, "Teste do WhatsApp — Integração TOTVS", { userId, subject: "[WhatsApp] Teste" })
  },

  /**
   * Sends the organization's active WhatsApp template of an event to the alert number and, when
   * enabled, to the client. Does nothing without settings, a template or a number. Never throws:
   * the e-mail it follows has already gone out.
   */
  async notify(organizationId: string, event: MessageTemplateEvent, vars: TemplateVars, client?: { id: string; phone?: string | null }) {
    try {
      const settings = await get(organizationId)
      if (!settings?.enabled) return
      const template = await messageTemplateService.findActive(organizationId, event, "WHATSAPP")
      if (!template?.bodyText.trim()) return
      const numbers = [settings.alertPhone, settings.sendToClient ? client?.phone : null].map(normalizePhone)
      const recipients = [...new Set(numbers.filter((n): n is string => !!n))]
      if (!recipients.length) return
      const text = interpolate(template.bodyText, { ...(await messageRenderService.baseVars(organizationId)), ...vars }, { escape: false })
      for (const to of recipients) {
        await deliver(settings, to, text, { clientId: client?.id, subject: `[WhatsApp] ${template.name}` }).catch(() => {})
      }
    } catch (error) {
      logger.error("Falha ao preparar o aviso por WhatsApp", { error: (error as Error).message })
    }
  },
}
