import { lastFour, maskDigits, maskName, maskToken } from "./mask"

const SECRET_KEY = /token|senha|password|secret|cookie|sess(a|ã)o|authorization/i
export const MAX_RESPONSE_CHARS = 200_000

/**
 * What a manual request may show: any value under a secret-looking key, and any string that
 * contains the channel's token, comes back masked. The token never reaches the screen, the
 * history or the logs in full.
 */
export function redactResponse(value: unknown, token?: string): unknown {
  const t = token && token.length >= 8 ? token : undefined
  const walk = (v: unknown, key = ""): unknown => {
    if (typeof v === "string") {
      if (SECRET_KEY.test(key) && v) return maskToken(lastFour(v))
      return t && v.includes(t) ? v.split(t).join(maskToken(lastFour(t))) : v
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key))
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]))
    return v
  }
  return walk(value)
}

/** Pretty JSON capped to a size the screen can hold. */
export function limitJson(value: unknown): { text: string; truncated: boolean } {
  const text = JSON.stringify(value, null, 2) ?? "null"
  return text.length > MAX_RESPONSE_CHARS ? { text: text.slice(0, MAX_RESPONSE_CHARS), truncated: true } : { text, truncated: false }
}

/** Parameters as the history stores them: ids stay, anything else is masked. */
export function maskParams(params: Record<string, string | number | boolean>): Record<string, string | number | boolean> {
  return Object.fromEntries(
    Object.entries(params).map(([k, v]) => {
      if (typeof v !== "string") return [k, v]
      if (/^\d+$/.test(v) && /^(id|limite|filtro)/i.test(k)) return [k, v]
      return [k, /^[\d\s().+-]+$/.test(v) ? maskDigits(v) : v.includes("@") ? `${v.slice(0, 1)}***` : maskName(v)]
    })
  )
}
