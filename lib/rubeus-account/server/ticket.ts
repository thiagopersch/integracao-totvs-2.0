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

const cookieSchema = z.object({ name: z.string(), value: z.string(), domain: z.string(), hostOnly: z.boolean() })

const payloadSchema = z.object({
  kind: z.literal("rubeus-ticket"),
  userId: z.string(),
  expiresAt: z.number(),
  cookies: z.array(cookieSchema),
})

export function sealTicket(userId: string, cookies: StoredCookie[], expiresAt: number = Date.now() + TICKET_TTL_MS): string {
  return encryptSecret(JSON.stringify({ kind: "rubeus-ticket", userId, expiresAt, cookies }))
}

function unseal<T extends { userId: string; expiresAt: number }>(sealed: string, userId: string, schema: z.ZodType<T>): T {
  const invalid = () => new RubeusAccountError("expired", "Sua sessão na Rubeus expirou — entre novamente.", { step: "sessão" })
  // `decryptSecret` returns unprefixed values as they are (legacy plain text): without this check
  // a hand-written JSON would be accepted as a ticket.
  if (!isEncrypted(sealed)) throw invalid()
  let payload: T
  try {
    payload = schema.parse(JSON.parse(decryptSecret(sealed)))
  } catch {
    throw invalid()
  }
  if (payload.userId !== userId || payload.expiresAt <= Date.now()) throw invalid()
  return payload
}

export function openTicket(ticket: string, userId: string): { cookies: StoredCookie[]; expiresAt: number } {
  const { cookies, expiresAt } = unseal(ticket, userId, payloadSchema)
  return { cookies, expiresAt }
}

/**
 * The "Integração TOTVS" session of one client. Sealed like the ticket: the ids inside select whose
 * logs Rubeus returns, so the browser must not be able to choose them.
 */
const integratorSchema = z.object({
  kind: z.literal("rubeus-integrator"),
  userId: z.string(),
  expiresAt: z.number(),
  clientId: z.string(),
  identity: z.object({ client: z.string(), user: z.string(), jwt: z.string() }),
  cookies: z.array(cookieSchema),
})

export type IntegratorSession = Omit<z.infer<typeof integratorSchema>, "kind" | "userId">

export function sealIntegratorSession(userId: string, session: IntegratorSession): string {
  return encryptSecret(JSON.stringify({ kind: "rubeus-integrator", userId, ...session }))
}

export function openIntegratorSession(sealed: string, userId: string): IntegratorSession {
  const { clientId, identity, cookies, expiresAt } = unseal(sealed, userId, integratorSchema)
  return { clientId, identity, cookies, expiresAt }
}
