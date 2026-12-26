/** Drops quotes wrapping the whole sender (`"Nome <a@b.com>"`), which the SMTP library reads as one invalid address. */
export function normalizeSender(value: string): string {
  return value.trim().replace(/^(["'])(.*<[^<>]*>|[^"'<>\s]+@[^"'<>\s]+)\1$/, "$2")
}
