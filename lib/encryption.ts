import bcrypt from "bcryptjs"
import { securitySettingsService } from "@/services/security-settings.service"

/** Used only if the settings read itself throws (securitySettingsService.get() already falls back
 *  to this same value) — kept here too so hashing never depends on that catch succeeding. */
const FALLBACK_SALT_ROUNDS = 12

export async function hashPassword(password: string, organizationId?: string): Promise<string> {
  const { bcryptSaltRounds } = await securitySettingsService
    .get(organizationId)
    .catch(() => ({ bcryptSaltRounds: FALLBACK_SALT_ROUNDS }))
  return bcrypt.hash(password, bcryptSaltRounds)
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}
