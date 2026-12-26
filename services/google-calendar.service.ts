/**
 * OAuth client per organization and Google connection per user. Only the refresh token is stored
 * (encrypted); access tokens live in this process's memory and events are never persisted.
 */
import { userCalendarService } from "@/services/user-calendar.service"
import { createHash } from "node:crypto"
import type { OAuth2Client } from "google-auth-library"
import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { assertPlainSecret, decryptSecret, encryptSecret } from "@/lib/secret-box"
import { isMissingTableError } from "@/lib/prisma-errors"
import { createRestGateway, toCalendarError } from "@/lib/google-calendar/rest"
import { createFakeGateway, isFakeGoogle } from "@/lib/google-calendar/fake"
import {
  DIRECTORY_SCOPE,
  createOAuthClient,
  type OAuthClientConfig,
  type OAuthResult,
} from "@/lib/google-calendar/oauth"
import { GoogleCalendarError, type CalendarGateway } from "@/lib/google-calendar/types"

export type CalendarSettingsInput = {
  clientId: string
  /** Empty keeps the stored secret (same convention as the SMTP password). */
  clientSecret?: string
  allowedDomains: string[]
  enabled: boolean
}

export type ConnectionStatus = {
  configured: boolean
  connected: boolean
  needsReauth: boolean
  email: string | null
  /** Whether the organization directory can be searched for guests. */
  directory: boolean
}

/** `calendarIds`: the calendars the user registered as theirs (empty = only their primary calendar). */
export type CalendarSession = { gateway: CalendarGateway; email: string; directory: boolean; calendarIds: string[] }

/** OAuth2Client per user: reuses the access token and refreshes it once even under parallel calls. */
const clients = new Map<string, { fingerprint: string; client: OAuth2Client }>()

const fingerprint = (value: string) => createHash("sha256").update(value).digest("base64url")

function authClient(userId: string, config: OAuthClientConfig, refreshToken: string): OAuth2Client {
  const key = fingerprint(`${config.clientId}:${config.clientSecret}:${refreshToken}`)
  const cached = clients.get(userId)
  if (cached?.fingerprint === key) return cached.client
  const client = createOAuthClient(config)
  client.setCredentials({ refresh_token: refreshToken })
  clients.set(userId, { fingerprint: key, client })
  return client
}

async function markReauth(userId: string) {
  clients.delete(userId)
  await prisma.googleCalendarConnection.updateMany({
    where: { userId },
    data: { status: "REAUTH_REQUIRED", refreshToken: null },
  })
}

/** Marks the connection when Google says the grant is gone, whatever call noticed it. */
function watched(userId: string, gateway: CalendarGateway): CalendarGateway {
  const wrap =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await fn(...args)
      } catch (error) {
        const mapped = toCalendarError(error)
        if (mapped.code === "REAUTH") await markReauth(userId)
        throw mapped
      }
    }
  return Object.fromEntries(Object.entries(gateway).map(([name, fn]) => [name, wrap(fn)])) as unknown as CalendarGateway
}

async function revoke(config: OAuthClientConfig | null, refreshToken: string | null) {
  if (!config || !refreshToken || isFakeGoogle()) return
  try {
    await createOAuthClient(config).revokeToken(decryptSecret(refreshToken))
  } catch (error) {
    // Best effort: the stored token is deleted either way.
    logger.warn("Não foi possível revogar o acesso no Google", { error: (error as Error).message })
  }
}

export const googleCalendarService = {
  getSettings(organizationId: string) {
    return prisma.googleCalendarSettings.findUnique({ where: { organizationId } })
  },

  /** Client id/secret of an enabled integration, or `null`. */
  async getOAuthConfig(organizationId: string): Promise<(OAuthClientConfig & { allowedDomains: string[] }) | null> {
    const settings = await this.getSettings(organizationId)
    if (!settings?.enabled) return null
    return {
      clientId: settings.clientId,
      clientSecret: decryptSecret(settings.clientSecret),
      allowedDomains: settings.allowedDomains,
    }
  },

  async saveSettings(organizationId: string, input: CalendarSettingsInput) {
    const existing = await this.getSettings(organizationId)
    if (!existing && !input.clientSecret) throw new Error("Informe o client secret")
    assertPlainSecret(input.clientSecret)
    const secret = input.clientSecret ? { clientSecret: encryptSecret(input.clientSecret) } : {}
    const data = { clientId: input.clientId, allowedDomains: input.allowedDomains, enabled: input.enabled, ...secret }
    // Tokens belong to the client that issued them: another client id makes every one useless.
    if (existing && existing.clientId !== input.clientId) {
      if (!input.clientSecret) throw new Error("Ao trocar o client ID, informe também o novo client secret")
      const users = await prisma.googleCalendarConnection.findMany({
        where: { organizationId },
        select: { userId: true },
      })
      await this.disconnectMany(users.map((u) => u.userId))
    }
    return prisma.googleCalendarSettings.upsert({
      where: { organizationId },
      update: data,
      create: { organizationId, ...data, clientSecret: encryptSecret(input.clientSecret ?? "") },
    })
  },

  async getStatus(userId: string, organizationId: string): Promise<ConnectionStatus> {
    const [settings, connection] = await Promise.all([
      this.getSettings(organizationId),
      prisma.googleCalendarConnection.findUnique({ where: { userId } }),
    ])
    const here = connection?.organizationId === organizationId ? connection : null
    const active = here?.status === "ACTIVE"
    return {
      configured: isFakeGoogle() || !!settings?.enabled,
      connected: !!active,
      needsReauth: here?.status === "REAUTH_REQUIRED",
      email: here?.googleEmail ?? null,
      directory: !!here?.scopes.includes(DIRECTORY_SCOPE),
    }
  },

  async saveConnection(userId: string, organizationId: string, result: OAuthResult) {
    const taken = await prisma.googleCalendarConnection.findFirst({
      where: { organizationId, googleSub: result.identity.sub, userId: { not: userId } },
      select: { id: true },
    })
    if (taken) throw new GoogleCalendarError("Essa conta Google já está conectada a outro usuário.", "CONFLICT")
    const data = {
      organizationId,
      googleSub: result.identity.sub,
      googleEmail: result.identity.email,
      refreshToken: encryptSecret(result.refreshToken ?? ""),
      scopes: result.scopes,
      status: "ACTIVE" as const,
    }
    clients.delete(userId)
    await prisma.googleCalendarConnection.upsert({ where: { userId }, update: data, create: { userId, ...data } })
  },

  async disconnect(userId: string) {
    await this.disconnectMany([userId])
  },

  /** Revokes at Google (best effort) and deletes the stored grants. Safe for users without one. */
  async disconnectMany(userIds: string[]) {
    if (!userIds.length) return
    try {
      const connections = await prisma.googleCalendarConnection.findMany({ where: { userId: { in: userIds } } })
      for (const connection of connections) {
        const config = await this.getOAuthConfig(connection.organizationId)
        await revoke(config, connection.refreshToken)
        clients.delete(connection.userId)
      }
      await prisma.googleCalendarConnection.deleteMany({ where: { userId: { in: userIds } } })
    } catch (error) {
      // A database still without these tables has no grant to remove: user management keeps working.
      if (!isMissingTableError(error)) throw error
    }
  },

  /** The signed-in user's calendar. Throws a typed error explaining what is missing. */
  async open(userId: string, organizationId: string): Promise<CalendarSession> {
    const connection = await prisma.googleCalendarConnection.findUnique({ where: { userId } })
    if (!connection || connection.organizationId !== organizationId) {
      throw new GoogleCalendarError("Conecte sua conta Google para usar a agenda.", "NOT_CONNECTED")
    }
    if (connection.status !== "ACTIVE" || !connection.refreshToken) {
      throw new GoogleCalendarError("O acesso ao Google expirou. Conecte sua conta novamente.", "REAUTH")
    }
    const directory = connection.scopes.includes(DIRECTORY_SCOPE)
    const calendarIds = (await userCalendarService.list(userId, organizationId)).map((c) => c.calendarId)
    if (isFakeGoogle())
      return { gateway: createFakeGateway(connection.googleEmail), email: connection.googleEmail, directory, calendarIds }

    const config = await this.getOAuthConfig(organizationId)
    if (!config)
      throw new GoogleCalendarError("A integração com o Google Agenda não está configurada.", "NOT_CONFIGURED")
    const auth = authClient(userId, config, decryptSecret(connection.refreshToken))
    return { gateway: watched(userId, createRestGateway(auth)), email: connection.googleEmail, directory, calendarIds }
  },
}
