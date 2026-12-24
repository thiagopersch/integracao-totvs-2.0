import { prisma } from "@/lib/prisma"
import { updateTag } from "@/lib/cache-invalidate"
import { getSecuritySettingsRow } from "@/queries/security-settings"

/**
 * Admin-editable authentication hardening policy (/admin/settings?tab=security). Platform-wide —
 * see prisma/schema.prisma SecuritySettings for why. Falls back to these same defaults (the values
 * that used to be fixed in config/auth.config.ts / lib/encryption.ts) whenever the row is missing
 * or the database can't be read: login and password hashing must never fail because of this.
 */
export type SecuritySettingsValues = {
  bcryptSaltRounds: number
  loginPerAccountMaxAttempts: number
  loginPerAccountWindowMinutes: number
  passwordMinLength: number
}

export const SECURITY_SETTINGS_DEFAULTS: SecuritySettingsValues = {
  bcryptSaltRounds: 12,
  loginPerAccountMaxAttempts: 8,
  loginPerAccountWindowMinutes: 15,
  passwordMinLength: 8,
}

/** Keeps an admin from saving a value that would lock everyone out or make hashing unusably slow. */
export const SECURITY_SETTINGS_LIMITS = {
  // bcrypt rounds are exponential: 14 is already ~4x the cost of 12.
  bcryptSaltRounds: { min: 10, max: 14 },
  loginPerAccountMaxAttempts: { min: 3, max: 50 },
  loginPerAccountWindowMinutes: { min: 5, max: 60 },
  // Never below 8: the password form's own schema (lib/validators.ts) already requires it there.
  passwordMinLength: { min: 8, max: 32 },
} as const

function clamp(value: number | undefined, limits: { min: number; max: number }, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(Math.max(Math.round(value), limits.min), limits.max)
}

export const securitySettingsService = {
  /** Effective policy right now. Safe to call from anywhere (login, password hashing) — never throws. */
  async get(): Promise<SecuritySettingsValues> {
    try {
      const row = await getSecuritySettingsRow()
      if (!row) return SECURITY_SETTINGS_DEFAULTS
      return {
        bcryptSaltRounds: clamp(
          row.bcryptSaltRounds,
          SECURITY_SETTINGS_LIMITS.bcryptSaltRounds,
          SECURITY_SETTINGS_DEFAULTS.bcryptSaltRounds
        ),
        loginPerAccountMaxAttempts: clamp(
          row.loginPerAccountMaxAttempts,
          SECURITY_SETTINGS_LIMITS.loginPerAccountMaxAttempts,
          SECURITY_SETTINGS_DEFAULTS.loginPerAccountMaxAttempts
        ),
        loginPerAccountWindowMinutes: clamp(
          row.loginPerAccountWindowMinutes,
          SECURITY_SETTINGS_LIMITS.loginPerAccountWindowMinutes,
          SECURITY_SETTINGS_DEFAULTS.loginPerAccountWindowMinutes
        ),
        passwordMinLength: clamp(
          row.passwordMinLength,
          SECURITY_SETTINGS_LIMITS.passwordMinLength,
          SECURITY_SETTINGS_DEFAULTS.passwordMinLength
        ),
      }
    } catch {
      return SECURITY_SETTINGS_DEFAULTS
    }
  },

  /** Upserts the single row (clamping every value) and invalidates the cached read. */
  async save(input: Partial<SecuritySettingsValues>, updatedByUserId: string): Promise<SecuritySettingsValues> {
    const current = await this.get()
    const next: SecuritySettingsValues = {
      bcryptSaltRounds: clamp(
        input.bcryptSaltRounds,
        SECURITY_SETTINGS_LIMITS.bcryptSaltRounds,
        current.bcryptSaltRounds
      ),
      loginPerAccountMaxAttempts: clamp(
        input.loginPerAccountMaxAttempts,
        SECURITY_SETTINGS_LIMITS.loginPerAccountMaxAttempts,
        current.loginPerAccountMaxAttempts
      ),
      loginPerAccountWindowMinutes: clamp(
        input.loginPerAccountWindowMinutes,
        SECURITY_SETTINGS_LIMITS.loginPerAccountWindowMinutes,
        current.loginPerAccountWindowMinutes
      ),
      passwordMinLength: clamp(
        input.passwordMinLength,
        SECURITY_SETTINGS_LIMITS.passwordMinLength,
        current.passwordMinLength
      ),
    }

    const existing = await prisma.securitySettings.findFirst({ select: { id: true } })
    if (existing) {
      await prisma.securitySettings.update({ where: { id: existing.id }, data: { ...next, updatedByUserId } })
    } else {
      await prisma.securitySettings.create({ data: { ...next, updatedByUserId } })
    }
    updateTag("security-settings")
    return next
  },

  /** Extra floor on top of the password form's own schema (which already requires 8): null when ok. */
  async passwordLengthProblem(password: string): Promise<string | null> {
    const { passwordMinLength } = await this.get()
    if (password.length < passwordMinLength) {
      return `A senha deve ter no mínimo ${passwordMinLength} caracteres`
    }
    return null
  },
}
