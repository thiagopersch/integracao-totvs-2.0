import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { preferenceSchema, type Preferences } from "@/lib/preferences"
import type { Prisma } from "@/generated/prisma/client"

/** Keys that are of the person. Everything else (favorites, clients remembered, models) is per organization. */
const ACCOUNT_KEYS = ["email", "emailDigestSentAt"]

/** The home organization keeps the plain key; the others are prefixed with their id. */
async function prefixFor(userId: string, organizationId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { organizationId: true } })
  return user?.organizationId === organizationId ? "" : `org:${organizationId}:`
}

export const preferenceService = {
  /** Never fails the page: without preferences the screens are simply the default ones. */
  async getAll(userId: string, organizationId: string): Promise<Preferences> {
    try {
      const [rows, prefix] = await Promise.all([
        prisma.userPreference.findMany({ where: { userId }, select: { key: true, value: true } }),
        prefixFor(userId, organizationId),
      ])
      return Object.fromEntries(
        rows.flatMap((row) => {
          if (ACCOUNT_KEYS.includes(row.key)) return [[row.key, row.value]]
          if (!prefix) return row.key.startsWith("org:") ? [] : [[row.key, row.value]]
          return row.key.startsWith(prefix) ? [[row.key.slice(prefix.length), row.value]] : []
        })
      )
    } catch (error) {
      logger.warn("Could not read user preferences", { error: (error as Error).message })
      return {}
    }
  },

  async set(userId: string, organizationId: string, key: string, value: unknown): Promise<void> {
    const schema = preferenceSchema(key)
    if (!schema) throw new Error("Preferência desconhecida")
    const data = schema.parse(value) as Prisma.InputJsonValue
    const stored = ACCOUNT_KEYS.includes(key) ? key : (await prefixFor(userId, organizationId)) + key
    await prisma.userPreference.upsert({
      where: { userId_key: { userId, key: stored } },
      create: { userId, key: stored, value: data },
      update: { value: data },
    })
  },
}
