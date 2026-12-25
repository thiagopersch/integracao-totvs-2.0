"use server"

import { z } from "zod"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { securitySettingsService } from "@/services/security-settings.service"
import { passwordResetService } from "@/services/password-reset.service"
import {
  SECURITY_BOOLEAN_FIELDS,
  SECURITY_NUMBER_FIELDS,
  SECURITY_TEXT_FIELDS,
  type SecurityPolicy,
} from "@/lib/security-policy"

const shape = <T extends object, S extends z.ZodType>(fields: T, schema: (key: keyof T) => S) =>
  Object.fromEntries(Object.keys(fields).map((key) => [key, schema(key as keyof T)])) as Record<keyof T, S>

const inputSchema = z.object({
  ...shape(SECURITY_NUMBER_FIELDS, () => z.number().finite()),
  ...shape(SECURITY_BOOLEAN_FIELDS, () => z.boolean()),
  ...shape(SECURITY_TEXT_FIELDS, (key) => z.string().max(SECURITY_TEXT_FIELDS[key].max)),
})

export async function getSecuritySettings() {
  const { organizationId } = await requirePermission("security_settings", "manage")
  const [settings, deliveryProblems] = await Promise.all([
    securitySettingsService.get(organizationId),
    passwordResetService.deliveryProblems(organizationId),
  ])
  return { settings, deliveryProblems }
}

export async function saveSecuritySettings(input: SecurityPolicy) {
  const { organizationId, userId } = await requirePermission("security_settings", "manage")

  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: "Valores inválidos" }
  const data = parsed.data as SecurityPolicy
  if (data.resetEmailBody.trim() && !data.resetEmailBody.includes("{{link}}")) {
    return { success: false as const, error: "O texto do e-mail de redefinição precisa conter {{link}}" }
  }

  // Requiring the e-mail code without a working e-mail would lock everyone out.
  const requires = data.twoFactorEnabled && (data.twoFactorRequiredAdmins || data.twoFactorRequiredAll)
  if (requires && (await passwordResetService.deliveryProblems(organizationId)).some((p) => /e-?mail|smtp/i.test(p))) {
    return { success: false as const, error: "Configure o envio de e-mail antes de exigir a verificação em duas etapas" }
  }

  try {
    const saved = await securitySettingsService.save(data, userId, organizationId)
    await auditService.log({
      action: "UPDATE",
      entity: "SecuritySettings",
      entityId: organizationId,
      organizationId,
      userId,
      newData: saved,
    })
    return { success: true as const, settings: saved }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
