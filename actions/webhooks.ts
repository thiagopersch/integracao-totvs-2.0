"use server"

import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { decryptSecret, encryptUserSecret } from "@/lib/secret-box"
import { isAllowedWebhookUrl } from "@/lib/webhook-target"
import { auditService } from "@/services/audit.service"
import { webhookService } from "@/services/webhook.service"

/** `url` empty keeps the saved one (it is never sent back to the browser). */
export async function saveWebhook(input: { url: string; events: string[]; enabled: boolean }) {
  const { organizationId } = await requirePermission("webhooks", "manage")
  const url = input.url.trim()
  if (url && !isAllowedWebhookUrl(url)) return { success: false, error: "Use o endereço https de um webhook do Slack ou do Teams" }
  const current = await prisma.outboundWebhook.findUnique({ where: { organizationId } })
  if (!url && !current) return { success: false, error: "Informe o endereço do webhook" }
  const data = {
    url: url ? encryptUserSecret(url) : current!.url,
    events: input.events.slice(0, 40).map(String),
    enabled: input.enabled === true,
  }
  await prisma.outboundWebhook.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data })
  await auditService.log({ action: "UPDATE", entity: "OutboundWebhook", entityId: organizationId, newData: { events: data.events, enabled: data.enabled } })
  return { success: true }
}

export async function testWebhook() {
  const { organizationId } = await requirePermission("webhooks", "manage")
  const hook = await prisma.outboundWebhook.findUnique({ where: { organizationId } })
  if (!hook) return { success: false, error: "Salve o endereço antes de testar" }
  try {
    await webhookService.post(decryptSecret(hook.url), "Teste do Integração TOTVS", "Se você está lendo isto, o canal está configurado.")
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}
