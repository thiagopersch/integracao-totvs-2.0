/**
 * Turns what the CRM writes in an event (HTML, text, JSON inside text) into blocks the screen can
 * show without rendering any HTML, and masks secrets first. Pure functions, no DOM.
 */

const SECRET_KEY = /secret|token|senha|password|passwd|authorization|api[_-]?key/i
const MASK = "********"

/** `X-Rubeus-Secret:abc`, `api_secret=abc`, `"token": "abc"` → the value becomes asterisks. */
export function maskSecrets(text: string): string {
  return text.replace(/(secret|token|senha|password|passwd|authorization|api[_-]?key)(["']?\s*[:=]\s*["']?)([^&\s"',}<]+)/gi, `$1$2${MASK}`)
}

/** Same for a parsed JSON: any value under a secret-looking key is masked. */
export function maskJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskJson)
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEY.test(k) && v !== null && typeof v !== "object" ? MASK : maskJson(v)]))
  }
  return typeof value === "string" ? maskSecrets(value) : value
}

export type ContentBlock =
  | { kind: "pair"; label: string; value: string }
  | { kind: "json"; label: string | null; json: string }
  | { kind: "text"; text: string }

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " }
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (m) => ENTITIES[m] ?? m)

/** The first `{…}`/`[…]` in the text that parses as JSON (the CRM wraps it in quotes: `Dados:'{…}'`). */
function extractJson(text: string): unknown | undefined {
  const start = text.search(/[{[]/)
  if (start < 0) return undefined
  const open = text[start]
  const close = open === "{" ? "}" : "]"
  for (let end = text.lastIndexOf(close); end > start; end = text.lastIndexOf(close, end - 1)) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1))
      if (parsed && typeof parsed === "object") return parsed
    } catch {
      /* try a shorter slice */
    }
  }
  return undefined
}

const stringify = (v: unknown) => JSON.stringify(maskJson(v), null, 2)

/** Blocks for one event description or any text; empty array when there is nothing to show. */
export function formatContent(raw: string | null | undefined): ContentBlock[] {
  if (!raw) return []
  const marked = raw
    .replace(/<b(?:\s[^>]*)?>([\s\S]*?)<\/b>/gi, "\u0001$1\u0002")
    .replace(/<\/?(p|br|div|li|tr|h\d)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
  const lines = decode(marked)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
  const blocks: ContentBlock[] = []
  for (const line of lines) {
    const m = /^\u0001(.+?)\u0002\s*([\s\S]*)$/.exec(line)
    const label = m ? m[1].replace(/[:\s]+$/, "").trim() : null
    const value = (m ? m[2] : line).replace(/\u0001|\u0002/g, "").trim()
    const json = extractJson(value)
    if (json !== undefined) blocks.push({ kind: "json", label, json: stringify(json) })
    else if (label) blocks.push({ kind: "pair", label, value: maskSecrets(value) })
    else blocks.push({ kind: "text", text: maskSecrets(value) })
  }
  return blocks
}

/** Long or structured enough to deserve the "eye" dialog instead of the table cell. */
export function isRichContent(raw: string | null | undefined, limit = 120): boolean {
  if (!raw) return false
  return raw.length > limit || /<[a-z][\s\S]*>/i.test(raw) || /[{[]\s*"/.test(raw)
}

/** One plain line for the table cell. */
export function plainPreview(raw: string | null | undefined, max = 100): string {
  const text = formatContent(raw)
    .map((b) => (b.kind === "pair" ? `${b.label}: ${b.value}` : b.kind === "text" ? b.text : `${b.label ?? ""} {…}`))
    .join(" · ")
  return text.length > max ? `${text.slice(0, max)}…` : text
}
