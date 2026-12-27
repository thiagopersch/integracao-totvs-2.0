export type RecentTest = { at: string; values: Record<string, string | boolean> }

export const RECENT_LIMIT = 8

/** Names of fields that identify a person or open a door: they are never kept. */
export const SENSITIVE_FIELD = /senha|password|key|card|security|cvv|login|holder|merchant|customer|buyer|address|cpf|token|expiration/i

/** A protection switched off is chosen again each time, never brought back by a shortcut. */
export const NEVER_RESTORED = ["useSsl"]

/** Newest first, without repeating a test already in the list. Only the listed fields are copied. */
export function addRecentTest<T extends object>(items: RecentTest[], form: T, fields: (keyof T & string)[], at = new Date().toISOString()): RecentTest[] {
  const values: RecentTest["values"] = {}
  for (const field of fields) {
    const value = form[field]
    if (!SENSITIVE_FIELD.test(field) && !NEVER_RESTORED.includes(field) && (typeof value === "string" || typeof value === "boolean") && value !== "") values[field] = value
  }
  if (Object.keys(values).length === 0) return items
  const same = JSON.stringify(values)
  return [{ at, values }, ...items.filter((item) => JSON.stringify(item.values) !== same)].slice(0, RECENT_LIMIT)
}
