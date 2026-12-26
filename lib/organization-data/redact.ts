import { maskJson, maskSecrets } from "@/lib/rubeus-crm/format-content"

/** Columns whose content is a credential: never shown, not even to the general administrator. */
const SECRET_FIELD = /passw|senha|secret|token(?!last4)|hash|apikey|privatekey|serviceaccountjson|credential(?!id)|receipturl|enc$|^pin/i

export const HIDDEN = "•••••• (oculto)"

/** Secrets inside free text: XML/SOAP envelopes, authorization headers, URLs with a user and password. */
function maskText(text: string) {
  if (text.startsWith("enc:")) return HIDDEN
  return maskSecrets(
    text
      .replace(/(<(?:[\w-]+:)?[\w-]*(?:password|senha|secret|token)[\w-]*(?:\s[^>]*)?>)[^<]+/gi, `$1${HIDDEN}`)
      .replace(/\b(Basic|Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/g, `$1 ${HIDDEN}`)
      .replace(/(:\/\/)[^/\s:@"]+:[^/\s@"]+@/g, "$1***:***@")
  )
}

function maskDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskDeep)
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, SECRET_FIELD.test(key) && typeof v === "string" && v ? HIDDEN : maskDeep(v)])
    )
  }
  return typeof value === "string" ? maskText(value) : value
}

/** A column of any model as the text shown on screen. */
export function displayValue(model: string, field: string, type: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—"
  if (type === "Bytes") return "(arquivo binário)"
  if (value instanceof Date) return value.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
  if (typeof value === "boolean") return value ? "Sim" : "Não"
  if (typeof value === "number") return String(value)
  // A webhook address is itself the credential.
  if (SECRET_FIELD.test(field) || (model === "OutboundWebhook" && field === "url")) return HIDDEN
  if (typeof value === "string") return maskText(value)
  return JSON.stringify(maskJson(maskDeep(value)), null, 2)
}
