// Cached read used by services/security-settings.service.ts (not a "use server" module, see queries/tags.ts).

import { cacheLife, cacheTag } from "next/cache"
import { prisma } from "@/lib/prisma"

export type SecuritySettingsRow = {
  bcryptSaltRounds: number
  loginPerAccountMaxAttempts: number
  loginPerAccountWindowMinutes: number
  passwordMinLength: number
}

/** The single row of SecuritySettings, or null if the admin never saved it yet (defaults apply). */
export async function getSecuritySettingsRow(): Promise<SecuritySettingsRow | null> {
  "use cache"
  cacheTag("security-settings")
  cacheLife("hours")
  return prisma.securitySettings.findFirst({
    select: {
      bcryptSaltRounds: true,
      loginPerAccountMaxAttempts: true,
      loginPerAccountWindowMinutes: true,
      passwordMinLength: true,
    },
  })
}
