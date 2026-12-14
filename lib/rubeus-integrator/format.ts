/** "https://crm…//api/Contato/cadastro" → "api/Contato/cadastro"; anything else is a TOTVS query. */
export function methodLabel(uri: string): string {
  const at = uri.indexOf("/api/")
  return at >= 0 ? uri.slice(at + 1) : "Consulta TOTVS"
}

/** "2026-12-14 15:31:40" → "14/12/2026 às 15:31:40" (Rubeus' own local time, no conversion). */
export function formatCreatedAt(value: string): string {
  const [, year, month, day, time] = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(value) ?? []
  return year ? `${day}/${month}/${year} às ${time}` : value
}

/** Group of a sentence code: "RB.INT.CAP.001.1" → "RB.INT.CAP". */
export function sentenceModule(code: string): string {
  const base = code.replace(/(\.\d+)+$/, "")
  return base === code ? "Outras" : base
}

/** Rows that only reached TOTVS carry no payload: Rubeus sends null, 0 or 1 instead. */
const isBlank = (value: string | null) => value === null || value === "" || value === "0" || value === "1"

export const payloadPreview = (value: string | null) => (isBlank(value) ? "Consulta TOTVS" : value!.slice(0, 200))

export type Payload = { kind: "empty" } | { kind: "json" | "text"; text: string }

/** Payloads arrive as JSON encoded in a string, sometimes twice. */
export function readPayload(value: string | null): Payload {
  if (isBlank(value)) return { kind: "empty" }
  try {
    let parsed: unknown = JSON.parse(value!)
    if (typeof parsed === "string") parsed = JSON.parse(parsed)
    if (parsed && typeof parsed === "object") return { kind: "json", text: JSON.stringify(parsed, null, 2) }
  } catch {
    // Not JSON: shown as received.
  }
  return { kind: "text", text: value! }
}
