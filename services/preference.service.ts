import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { preferenceSchema, type Preferences } from "@/lib/preferences"
import type { Prisma } from "@/generated/prisma/client"

export const preferenceService = {
  /** Never fails the page: without preferences the screens are simply the default ones. */
  async getAll(userId: string): Promise<Preferences> {
    try {
      const rows = await prisma.userPreference.findMany({ where: { userId }, select: { key: true, value: true } })
      return Object.fromEntries(rows.map((row) => [row.key, row.value]))
    } catch (error) {
      logger.warn("Could not read user preferences", { error: (error as Error).message })
      return {}
    }
  },

  async set(userId: string, key: string, value: unknown): Promise<void> {
    const schema = preferenceSchema(key)
    if (!schema) throw new Error("Preferência desconhecida")
    const data = schema.parse(value) as Prisma.InputJsonValue
    await prisma.userPreference.upsert({
      where: { userId_key: { userId, key } },
      create: { userId, key, value: data },
      update: { value: data },
    })
  },
}
