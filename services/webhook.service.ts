import { eventForNotificationType } from "@/lib/message-templates/events"
import { prisma } from "@/lib/prisma"
import { decryptSecret } from "@/lib/secret-box"
import { isAllowedWebhookUrl, webhookPayload } from "@/lib/webhook-target"

async function post(url: string, title: string, body: string) {
  if (!isAllowedWebhookUrl(url)) throw new Error("Endereço de webhook não permitido")
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(webhookPayload(url, title, body)),
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  })
  if (!response.ok) throw new Error(`O canal respondeu ${response.status}`)
}

export const webhookService = {
  post,

  /** One message per event, however many users were notified. Never throws: the channel is a copy. */
  async forward(notifications: { organizationId: string; type: string; title: string; body: string }[]) {
    try {
      const unique = [...new Map(notifications.map((n) => [`${n.organizationId}|${n.title}|${n.body}`, n])).values()]
      const hooks = await prisma.outboundWebhook.findMany({
        where: { organizationId: { in: [...new Set(unique.map((n) => n.organizationId))] }, enabled: true },
      })
      for (const hook of hooks) {
        const url = decryptSecret(hook.url)
        for (const n of unique) {
          if (n.organizationId !== hook.organizationId || !hook.events.includes(eventForNotificationType(n.type))) continue
          await post(url, n.title, n.body)
        }
      }
    } catch (error) {
      console.error("[webhook] falha ao enviar:", (error as Error).message)
    }
  },
}
