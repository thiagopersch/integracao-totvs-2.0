/**
 * Pure helpers behind the response viewer of /rubeus/crm/requests: the same parsed JSON shown as
 * XML or as a table. Client-safe (no server imports).
 */
import { XMLBuilder } from "fast-xml-parser"

const builder = new XMLBuilder({ ignoreAttributes: true, format: true, indentBy: "  ", suppressEmptyNode: false })

/** XML element names cannot hold spaces/punctuation or start with a digit. */
export function xmlName(key: string): string {
  const clean = key.replace(/[^A-Za-z0-9_.-]/g, "_")
  return /^[A-Za-z_]/.test(clean) ? clean : `_${clean}`
}

function toXmlNode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toXmlNode)
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [xmlName(k), toXmlNode(v)])
    )
  }
  return value === null || value === undefined ? "" : value
}

/** JSON → indented XML. Arrays repeat their element; a non-object root is wrapped in `<resposta>`. */
export function jsonToXmlText(data: unknown): string {
  const root =
    data && typeof data === "object" && !Array.isArray(data)
      ? (toXmlNode(data) as Record<string, unknown>)
      : { resposta: toXmlNode(data) }
  const body = builder.build(Object.keys(root).length === 1 ? root : { resposta: root })
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body}`.trimEnd()
}

export interface TableView {
  /** Where the rows came from (e.g. `dados`), empty for the root. */
  path: string
  columns: string[]
  rows: Record<string, unknown>[]
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)

function isRecordArray(v: unknown): v is Record<string, unknown>[] {
  return Array.isArray(v) && v.length > 0 && v.every(isRecord)
}

/** First array of objects found breadth-first (e.g. `dados`); otherwise the root's own key/value pairs. */
export function toTable(data: unknown): TableView | null {
  const queue: { path: string; value: unknown }[] = [{ path: "", value: data }]
  while (queue.length) {
    const { path, value } = queue.shift()!
    if (isRecordArray(value)) return build(path, value)
    if (isRecord(value))
      for (const [k, v] of Object.entries(value)) queue.push({ path: path ? `${path}.${k}` : k, value: v })
    else if (Array.isArray(value)) value.forEach((v, i) => queue.push({ path: `${path}[${i}]`, value: v }))
  }
  if (isRecord(data)) return build("", [data])
  if (Array.isArray(data) && data.length)
    return build(
      "",
      data.map((v) => ({ valor: v }))
    )
  return null
}

function build(path: string, rows: Record<string, unknown>[]): TableView {
  const columns: string[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key)
        columns.push(key)
      }
    }
  }
  return { path, columns, rows }
}

/** What a table cell shows: scalars as text, nested values as compact JSON. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

/** Sorts rows by one column: numbers numerically, everything else with locale collation; blanks last. */
export function sortRows(
  rows: Record<string, unknown>[],
  column: string,
  direction: "asc" | "desc"
): Record<string, unknown>[] {
  const factor = direction === "asc" ? 1 : -1
  const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" })
  return [...rows].sort((a, b) => {
    const x = cellText(a[column])
    const y = cellText(b[column])
    if (!x && y) return 1
    if (x && !y) return -1
    return collator.compare(x, y) * factor
  })
}

export type StatusTone = "success" | "warning" | "danger" | "muted"

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  301: "Moved Permanently",
  302: "Found",
  304: "Not Modified",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  408: "Request Timeout",
  419: "Page Expired",
  422: "Unprocessable Entity",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
}

export function statusLabel(status: number): { text: string; tone: StatusTone } {
  const text = STATUS_TEXT[status]
  const tone: StatusTone =
    status >= 500 ? "danger" : status >= 400 ? "warning" : status >= 200 && status < 400 ? "success" : "muted"
  return { text: text ? `${status} ${text}` : String(status), tone }
}
