/**
 * Masks for the CRM Rubeus screens. Dependency-free so client components can import it.
 * Tokens never travel to the browser — the server sends `maskToken(last4)` instead; documents,
 * e-mails and phones are masked in the search history so it never becomes a copy of the CRM.
 */

export const TOKEN_MASK_LENGTH = 8

/** `********abcd`: asterisks plus the last four characters of the token. */
export function maskToken(last4: string): string {
  return `${"*".repeat(TOKEN_MASK_LENGTH)}${last4}`
}

export function lastFour(value: string): string {
  return value.slice(-4)
}

const digits = (value: string) => value.replace(/\D/g, "")

/** CPF/CNPJ/phone: only the last two digits stay. */
export function maskDigits(value: string): string {
  const d = digits(value)
  if (!d) return ""
  return `${"*".repeat(Math.max(d.length - 2, 0))}${d.slice(-2)}`
}

export function maskEmail(value: string): string {
  const [user = "", domain = ""] = value.trim().split("@")
  if (!domain) return `${user.slice(0, 1)}***`
  return `${user.slice(0, 1)}***@${domain}`
}

/** Name: first name stays, the rest becomes initials. */
export function maskName(value: string): string {
  const [first = "", ...rest] = value.trim().split(/\s+/)
  return [first, ...rest.map((part) => `${part.slice(0, 1)}.`)].join(" ").trim()
}

export type CrmSearchField = "nome" | "nomeSocial" | "email" | "cpf" | "cnpj" | "telefone"

/** What the history stores of a search: the field and a masked term — never the raw one. */
export function maskCriteria(field: CrmSearchField, term: string): { field: CrmSearchField; term: string } {
  if (field === "cpf" || field === "cnpj" || field === "telefone") return { field, term: maskDigits(term) }
  if (field === "email") return { field, term: maskEmail(term) }
  return { field, term: maskName(term) }
}
