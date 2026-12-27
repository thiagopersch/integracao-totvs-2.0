"use server"

import { applyBranding } from "@/lib/organization-branding"
import { requirePermission } from "@/lib/rbac"

/** Identity of the organization in use; the first organization's is also the login screen's. */
export async function saveBranding(formData: FormData) {
  const { organizationId, userId } = await requirePermission("security_settings", "manage")
  try {
    return { success: true as const, branding: await applyBranding(organizationId, userId, formData) }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
