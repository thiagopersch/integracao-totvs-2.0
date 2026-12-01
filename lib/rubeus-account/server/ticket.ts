import { z } from "zod"
import type { StoredCookie } from "@/lib/rubeus-account/server/cookie-jar"
import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { decryptSecret, encryptSecret, isEncrypted } from "@/lib/secret-box"

/**
 * The Rubeus account session between "Entrar" and "Acessar". The server keeps nothing: the cookies
 * travel back to the page encrypted (AES-256-GCM), bound to the app user and short-lived, and die
 * with the page's memory.
 */
export const TICKET_TTL_MS = 30 * 60_000

const payloadSchema = z.object({
  kind: z.literal("rubeus-ticket"),
  userId: z.string(),
  expiresAt: z.number(),
  cookies: z.array(z.object({ name: z.string(), value: z.string(), domain: z.string(), hostOnly: z.boolean() })),
})

export function sealTicket(userId: string, cookies: StoredCookie[], expiresAt: number = Date.now() + TICKET_TTL_MS): string {
  return encryptSecret(JSON.stringify({ kind: "rubeus-ticket", userId, expiresAt, cookies }))
}

export function openTicket(ticket: string, userId: string): { cookies: StoredCookie[]; expiresAt: number } {
  const invalid = () => new RubeusAccountError("expired", "Sua sessão na Rubeus expirou — entre novamente.", { step: "sessão" })
  // `decryptSecret` returns unprefixed values as they are (legacy plain text): without this check
  // a hand-written JSON would be accepted as a ticket.
  if (!isEncrypted(ticket)) throw invalid()
  let payload: z.infer<typeof payloadSchema>
  try {
    payload = payloadSchema.parse(JSON.parse(decryptSecret(ticket)))
  } catch {
    throw invalid()
  }
  if (payload.userId !== userId || payload.expiresAt <= Date.now()) throw invalid()
  return { cookies: payload.cookies, expiresAt: payload.expiresAt }
}
