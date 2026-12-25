/** Meta WhatsApp Cloud API: number format, payload and the send call. */
const GRAPH_URL = "https://graph.facebook.com/v27.0"

/** Digits with country code. A number with 10 or 11 digits is taken as Brazilian (DDD + number). */
export function normalizePhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "").replace(/^0+/, "")
  const full = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
  return full.length >= 12 && full.length <= 15 ? full : null
}

export type WhatsAppTemplate = { name: string; language: string }

export function buildPayload(to: string, text: string, template?: WhatsAppTemplate | null) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to }
  if (!template) return { ...base, type: "text", text: { body: text.slice(0, 4096) } }
  // Meta refuses line breaks, tabs and long runs of spaces inside a template variable.
  const flat = text.replace(/\s*[\r\n\t]+\s*/g, " | ").replace(/ {2,}/g, " ").trim().slice(0, 1000)
  return {
    ...base,
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language },
      components: [{ type: "body", parameters: [{ type: "text", text: flat }] }],
    },
  }
}

export async function callCloudApi(input: { phoneNumberId: string; token: string; payload: object; timeoutMs: number }): Promise<void> {
  const response = await fetch(`${GRAPH_URL}/${encodeURIComponent(input.phoneNumberId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(input.payload),
    signal: AbortSignal.timeout(input.timeoutMs),
    cache: "no-store",
  })
  if (response.ok) return
  const body = (await response.json().catch(() => null)) as { error?: { message?: string; code?: number } } | null
  throw new Error(body?.error ? `${body.error.message} (código ${body.error.code})` : `HTTP ${response.status}`)
}
