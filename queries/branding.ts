// Cached read for the public login screen. Not a "use server" module.
import { cacheLife, cacheTag } from "next/cache"
import { BRANDING_KEY, DEFAULT_BRANDING, parseBranding, type Branding } from "@/lib/branding"
import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"

export async function getBranding(): Promise<Branding> {
  "use cache"
  cacheTag("branding")
  cacheLife("minutes")
  try {
    const row = await prisma.appConfig.findUnique({ where: { key: BRANDING_KEY } })
    return parseBranding(row?.value)
  } catch (error) {
    logger.warn("Branding unreadable, using the default", { error: (error as Error).message })
    return DEFAULT_BRANDING
  }
}
