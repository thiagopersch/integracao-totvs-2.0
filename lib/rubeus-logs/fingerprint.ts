import { createHash } from "node:crypto"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"

/**
 * Two occurrences are "the same error" when category and description match once everything that
 * changes from one person or request to the next is replaced. The result is also the group's title,
 * so personal data (name, e-mail, CPF, phone) never reaches it.
 */
const REPLACEMENTS: [RegExp, string][] = [
  [/https?:\/\/\S+/gi, "{url}"],
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "{email}"],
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
  for (const [pattern, placeholder] of REPLACEMENTS) text = text.replace(pattern, placeholder)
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
