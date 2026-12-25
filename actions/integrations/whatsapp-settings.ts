"use server"

import { z } from "zod"
import { requirePermission } from "@/lib/rbac"
import { normalizePhone } from "@/lib/whatsapp/cloud"
import { auditService } from "@/services/audit.service"
import { whatsappService } from "@/services/whatsapp.service"

const schema = z.object({
  enabled: z.boolean(),
  phoneNumberId: z.string().trim().regex(/^\d{5,30}$/, "O ID do número de telefone tem só dígitos"),
  accessToken: z.string().trim().max(1000).optional(),
  templateName: z.string().trim().regex(/^[a-z0-9_]{0,512}$/, "Nome do modelo: letras minúsculas, números e _"),
  templateLanguage: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Idioma no formato pt_BR"),
  sendToClient: z.boolean(),
  alertPhone: z.string().trim().max(30),
})

/** Same people who manage the e-mail sending. The token never goes back to the browser. */
export async function getWhatsAppSettings() {
  const { organizationId } = await requirePermission("email_settings", "manage")
  const settings = await whatsappService.get(organizationId)
  if (!settings) return null
  const { enabled, phoneNumberId, templateName, templateLanguage, sendToClient, alertPhone } = settings
  return { enabled, phoneNumberId, templateName: templateName ?? "", templateLanguage, sendToClient, alertPhone: alertPhone ?? "" }
}

export async function saveWhatsAppSettings(input: unknown) {
  const { organizationId, userId } = await requirePermission("email_settings", "manage")
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
  const { alertPhone, templateName, accessToken, ...data } = parsed.data
  if (alertPhone && !normalizePhone(alertPhone)) return { success: false as const, error: "Número de alerta inválido: informe DDD e número" }
  try {
    const values = { ...data, alertPhone: alertPhone || null, templateName: templateName || null }
    await whatsappService.save(organizationId, { ...values, accessToken: accessToken || undefined })
    await auditService.log({ action: "UPDATE", entity: "WhatsAppSettings", entityId: organizationId, organizationId, userId, newData: values })
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function sendWhatsAppTest(phone: string) {
  const { organizationId, userId } = await requirePermission("email_settings", "manage")
  try {
    await whatsappService.sendTest(organizationId, String(phone), userId)
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
