// Cached reads of the organization's AI settings. Not a "use server" module (see queries/tags.ts).

import { cacheLife, cacheTag } from "next/cache"
import { prisma } from "@/lib/prisma"

/**
 * Whether the AI assistant is turned on — read by the dashboard layout on every navigation, so it
 * is cached and invalidated by saveAiSettings (`ai-settings:{organizationId}`).
 */
export async function getAiAssistantEnabled(organizationId: string): Promise<boolean> {
  "use cache"
  cacheTag("ai-settings", `ai-settings:${organizationId}`)
  cacheLife("hours")
  const settings = await prisma.aiSettings.findUnique({ where: { organizationId }, select: { enabled: true } })
  return !!settings?.enabled
}
