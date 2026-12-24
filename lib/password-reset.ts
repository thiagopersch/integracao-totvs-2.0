// Pure helpers of "Esqueci minha senha" (services/password-reset.service.ts).
import { createHash, randomBytes } from "node:crypto"

/** 256 random bits; only `hash` is ever stored. */
export function createResetToken() {
  const token = randomBytes(32).toString("base64url")
  return { token, hash: hashResetToken(token) }
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

/** The token travels in the URL fragment: it is never sent to the server nor written to access logs. */
export function resetLink(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/forgot-password/redefinir#token=${token}`
}

export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-z]+)\s*\}\}/gi, (match, key: string) => vars[key.toLowerCase()] ?? match)
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** Plain text → minimal HTML: escaped, line breaks kept, and `link` (if present) clickable. */
export function textToEmailHtml(text: string, link?: string): string {
  let html = escapeHtml(text).replace(/\n/g, "<br>")
  if (link) {
    const escaped = escapeHtml(link)
    html = html.replaceAll(escaped, `<a href="${escaped}">${escaped}</a>`)
  }
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${html}</div>`
}
