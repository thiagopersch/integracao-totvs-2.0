"use server"

import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { securitySettingsService } from "@/services/security-settings.service"
import { passwordResetService } from "@/services/password-reset.service"
import {
  SECURITY_BOOLEAN_FIELDS,
  SECURITY_NUMBER_FIELDS,
  SECURITY_TEMPLATE_FIELDS,
  SECURITY_TEXT_FIELDS,
  type SecurityPolicy,
} from "@/lib/security-policy"

const shape = <T extends object, S extends z.ZodType>(fields: T, schema: (key: keyof T) => S) =>
  Object.fromEntries(Object.keys(fields).map((key) => [key, schema(key as keyof T)])) as Record<keyof T, S>

const inputSchema = z.object({
  ...shape(SECURITY_NUMBER_FIELDS, () => z.number().finite()),
  ...shape(SECURITY_BOOLEAN_FIELDS, () => z.boolean()),
  ...shape(SECURITY_TEXT_FIELDS, (key) => z.string().max(SECURITY_TEXT_FIELDS[key].max)),
  ...shape(SECURITY_TEMPLATE_FIELDS, () => z.string().max(64)),
})

/** Templates that can be linked to an account e-mail. */
const accountTemplates = (organizationId: string) => ({ organizationId, channel: "EMAIL" as const, isActive: true, deletedAt: null })

export async function getSecuritySettings() {
  const { organizationId } = await requirePermission("security_settings", "manage")
  const [stored, deliveryProblems, templates] = await Promise.all([
    securitySettingsService.get(organizationId),
    passwordResetService.deliveryProblems(organizationId),
    prisma.messageTemplate.findMany({
      where: { ...accountTemplates(organizationId), event: { in: Object.values(SECURITY_TEMPLATE_FIELDS) } },
      select: { id: true, name: true, event: true },
      orderBy: { name: "asc" },
    }),
  ])
  const settings = { ...stored }
  // A linked template that was since deactivated or removed shows as "none", so saving isn't refused.
  for (const key of Object.keys(SECURITY_TEMPLATE_FIELDS) as (keyof typeof SECURITY_TEMPLATE_FIELDS)[]) {
    if (!templates.some((t) => t.id === settings[key])) settings[key] = ""
  }
  return { settings, deliveryProblems, templates }
}

export async function saveSecuritySettings(input: SecurityPolicy) {
  const { organizationId, userId } = await requirePermission("security_settings", "manage")

  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: "Valores inválidos" }
  const data = parsed.data as SecurityPolicy
  if (data.resetEmailBody.trim() && !data.resetEmailBody.includes("{{link}}")) {
    return { success: false as const, error: "O texto do e-mail de redefinição precisa conter {{link}}" }
  }

  for (const key of Object.keys(SECURITY_TEMPLATE_FIELDS) as (keyof typeof SECURITY_TEMPLATE_FIELDS)[]) {
    if (!data[key]) continue
    const found = await prisma.messageTemplate.count({
      where: { id: data[key], event: SECURITY_TEMPLATE_FIELDS[key], ...accountTemplates(organizationId) },
    })
    if (!found) return { success: false as const, error: "O modelo de e-mail escolhido não está mais disponível" }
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
