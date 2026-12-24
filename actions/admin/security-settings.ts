"use server"

import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { securitySettingsService, SECURITY_SETTINGS_LIMITS } from "@/services/security-settings.service"

export async function getSecuritySettings() {
  await requirePermission("security_settings", "manage")
  return { settings: await securitySettingsService.get(), limits: SECURITY_SETTINGS_LIMITS }
}

export async function saveSecuritySettings(formData: FormData) {
  const { organizationId, userId } = await requirePermission("security_settings", "manage")

  const bcryptSaltRounds = Number(formData.get("bcryptSaltRounds"))
  const loginPerAccountMaxAttempts = Number(formData.get("loginPerAccountMaxAttempts"))
  const loginPerAccountWindowMinutes = Number(formData.get("loginPerAccountWindowMinutes"))
  const passwordMinLength = Number(formData.get("passwordMinLength"))

  if (
    !Number.isFinite(bcryptSaltRounds) ||
    !Number.isFinite(loginPerAccountMaxAttempts) ||
    !Number.isFinite(loginPerAccountWindowMinutes) ||
    !Number.isFinite(passwordMinLength)
  ) {
    return { success: false as const, error: "Valores inválidos" }
  }

  try {
    const saved = await securitySettingsService.save(
      { bcryptSaltRounds, loginPerAccountMaxAttempts, loginPerAccountWindowMinutes, passwordMinLength },
      userId
    )
    await auditService.log({
      action: "UPDATE",
      entity: "SecuritySettings",
      entityId: "singleton",
      organizationId,
      userId,
      newData: saved,
    })
    return { success: true as const, settings: saved }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
