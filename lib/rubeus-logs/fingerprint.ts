import { createHash } from "node:crypto"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"

/**
 * Two occurrences are "the same error" when category and description match once everything that
 * changes from one person or request to the next is replaced. The result is also the group's title,
 * so personal data (name, e-mail, CPF, phone) never reaches it.
 */
const MASK_FIRST: [RegExp, string][] = [
  [/https?:\/\/\S+/gi, "{url}"],
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "{email}"],
]

/**
 * TOTVS Query errors are identified by the query code (`1-S-RB.PS.IM.01`, `S-1-RB.PS.IM.01`): dotted upper-case
 * segments with the coligada/system prefix. It identifies the error, not a person, so it must survive the
 * digit masking below instead of becoming `{n}-S-RB.PS.IM.{n}`.
 */
const QUERY_CODE = /(?<![\w.-])(?:[A-Z0-9]+-)*[A-Z]{1,4}(?:\.[A-Z0-9]+){2,}(?:-[A-Z0-9]+)*/g
// Private-use characters stand in for the codes while the masks run (they hold no digits or spaces).
const CODE_SLOT = 0xe100

const MASK_REST: [RegExp, string][] = [
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "{id}"],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, "{documento}"],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "{documento}"],
  [/\b\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?/g, "{data}"],
  [/\b\d{2}\/\d{2}\/\d{4}( \d{2}:\d{2}(:\d{2})?)?/g, "{data}"],
  // Tokens and hashes: long runs mixing letters and digits.
  [/\b(?=[A-Za-z_-]*\d)(?=\d*[A-Za-z_-])[A-Za-z0-9_-]{16,}\b/g, "{id}"],
  [/\d+([.,]\d+)*/g, "{n}"],
]

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export function normalizeErrorDescription(description: string | null | undefined, personName?: string | null): string {
  let text = description ?? ""
  const name = personName?.trim()
  if (name && name.length > 2) text = text.replace(new RegExp(escapeRegExp(name), "gi"), "{pessoa}")
  for (const [pattern, placeholder] of MASK_FIRST) text = text.replace(pattern, placeholder)
  const codes: string[] = []
  text = text.replace(QUERY_CODE, (code) => String.fromCharCode(CODE_SLOT + codes.push(code) - 1))
  for (const [pattern, placeholder] of MASK_REST) text = text.replace(pattern, placeholder)
  text = text.replace(/[-]/g, (slot) => codes[slot.charCodeAt(0) - CODE_SLOT] ?? "")
  return text.replace(/\s+/g, " ").trim().slice(0, 300)
}

type ErrorRow = Pick<RubeusLogRow, "categories_id" | "categories_title" | "description" | "person_name">

export function errorTitle(row: ErrorRow): string {
  return normalizeErrorDescription(row.description, row.person_name) || row.categories_title || "Erro sem descrição"
}

export function errorFingerprint(row: ErrorRow): string {
  const key = `${row.categories_id ?? ""}|${normalizeErrorDescription(row.description, row.person_name).toLowerCase()}`
  return createHash("sha256").update(key).digest("hex").slice(0, 32)
}
