"use server"

import { updateTag } from "next/cache"
import { BRANDING_KEY, parseBranding } from "@/lib/branding"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { saveImageUpload } from "@/lib/upload"
import { organizationIdentity } from "@/queries/organization-identity"
import { auditService } from "@/services/audit.service"

/** Identity of the organization in use; the first organization's is also the login screen's. */
export async function saveBranding(formData: FormData) {
  const { organizationId, userId } = await requirePermission("security_settings", "manage")
  try {
    const { branding: current, isPrimary } = await organizationIdentity(organizationId)
    const file = formData.get("logo")
    let logoUrl = formData.get("removeLogo") === "true" ? null : current.logoUrl
    if (file instanceof File && file.size > 0) logoUrl = await saveImageUpload(file, "logo", { organizationId })
    const branding = parseBranding(
      JSON.stringify({ name: formData.get("name"), color: formData.get("color"), logoUrl })
    )
    const { configs } = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { configs: true } })
    const merged = { ...(configs as Record<string, unknown> | null), brand: { ...branding } }
    await prisma.organization.update({ where: { id: organizationId }, data: { configs: merged } })
    // The color travels in the session: members' open sessions re-read it on their next request.
    await prisma.user.updateMany({ where: { memberships: { some: { organizationId } } }, data: { updatedAt: new Date() } })
    if (isPrimary) {
      const value = JSON.stringify(branding)
      await prisma.appConfig.upsert({
        where: { key: BRANDING_KEY },
        create: { key: BRANDING_KEY, value, type: "json", description: "Identidade visual da tela de login" },
        update: { value },
      })
      updateTag("branding")
    }
    await auditService.log({ action: "UPDATE", entity: "Branding", entityId: organizationId, organizationId, userId, newData: { ...branding } })
    return { success: true as const, branding }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
