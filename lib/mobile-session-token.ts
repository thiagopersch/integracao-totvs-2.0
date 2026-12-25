import { signMobileToken } from "@/lib/mobile-token"
import { securitySettingsService } from "@/services/security-settings.service"

/** A mobile token valid for as long as the security policy says (lib/mobile-token.ts stays DB-free
 *  for proxy verification). */
export async function issueMobileToken(userId: string, authAt: number = Date.now()) {
  const { mobileTokenDays } = await securitySettingsService.getForUser(userId)
  return signMobileToken(userId, authAt, mobileTokenDays * 24 * 60 * 60)
}
