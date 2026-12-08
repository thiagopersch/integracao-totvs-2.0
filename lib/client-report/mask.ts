/**
 * A returned payload quoted in a report leaves the app, so what identifies a person (or opens
 * something) is hidden first: whole values under telling field names, then patterns in the text.
 * Over-hiding is fine here; it is a sample.
 */

const HIDDEN = "•••"
const SENSITIVE_KEY =
  /nome|name|e-?mail|cpf|cnpj|\brg\b|document|telefone|celular|phone|fone|endere|address|logradouro|bairro|\bcep\b|nascimento|birth|mae|pai|senha|password|token|secret|authorization|chave|key|cookie|session|login|usuario|user/i

const PATTERNS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, HIDDEN],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, HIDDEN],
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, HIDDEN],
  [/(\+?\d{2}\s?)?\(?\d{2}\)?\s?\d{4,5}-?\d{4}\b/g, HIDDEN],
  [/\b(bearer|basic)\s+[\w+/=.-]+/gi, `$1 ${HIDDEN}`],
  [/\b(?=[A-Za-z_-]*\d)(?=\d*[A-Za-z_-])[A-Za-z0-9_-]{24,}\b/g, HIDDEN],
]

const PARTICLES = new Set(["das", "dos", "del"])
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

function maskText(text: string, personName?: string | null): string {
  const name = personName?.trim()
  if (name && name.length > 2) {
    const parts = [name, ...name.split(/\s+/).filter((p) => p.length > 2 && !PARTICLES.has(p.toLowerCase()))]
    for (const part of parts)
      text = text.replace(new RegExp(`(?<![\\p{L}])${escapeRegExp(part)}(?![\\p{L}])`, "giu"), HIDDEN)
  }
  for (const [pattern, replacement] of PATTERNS) text = text.replace(pattern, replacement)
  return text
}

function maskValue(value: unknown, personName?: string | null): unknown {
  if (typeof value === "string") return maskText(value, personName)
  if (Array.isArray(value)) return value.map((v) => maskValue(v, personName))
  if (!value || typeof value !== "object") return value
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      SENSITIVE_KEY.test(key) && v !== null && v !== "" ? HIDDEN : maskValue(v, personName),
    ])
  )
}

export function maskPayload(
  content: string,
  personName?: string | null,
  limit = 1500
): { code: string; lang: "json" | "html" } {
  let code: string
  let lang: "json" | "html" = "json"
  try {
    code = JSON.stringify(maskValue(JSON.parse(content), personName), null, 2)
  } catch {
    // XML, HTML, cut-off JSON or plain text: hide the same fields by their surroundings.
    lang = /^\s*</.test(content) ? "html" : "json"
    code = maskText(
      content
        .replace(/("([^"\n]{1,60})"\s*:\s*)("(?:[^"\\]|\\.)*"?|-?\d+)/g, (all, head: string, key: string) =>
          SENSITIVE_KEY.test(key) ? `${head}"${HIDDEN}"` : all
        )
        .replace(/<([\w:.-]+)([^<>]*)>([^<]+)<\/\1>/g, (all, tag: string, attrs: string) =>
          SENSITIVE_KEY.test(tag) ? `<${tag}${attrs}>${HIDDEN}</${tag}>` : all
        )
        .replace(/\b([\w.-]{2,40})=([^&\s"<>]+)/g, (all, key: string) =>
          SENSITIVE_KEY.test(key) ? `${key}=${HIDDEN}` : all
        ),
      personName
    )
  }
  return { code: code.length > limit ? `${code.slice(0, limit)}\n… (cortado)` : code, lang }
}
