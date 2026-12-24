"use server"

import { updateTag } from "next/cache"
import { BRANDING_KEY, parseBranding } from "@/lib/branding"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { saveImageUpload } from "@/lib/upload"
import { auditService } from "@/services/audit.service"

/** Platform-wide, like the rest of the Security tab. */
export async function saveBranding(formData: FormData) {
  const { organizationId, userId } = await requirePermission("security_settings", "manage")
  try {
    const current = parseBranding((await prisma.appConfig.findUnique({ where: { key: BRANDING_KEY } }))?.value)
    const file = formData.get("logo")
    let logoUrl = formData.get("removeLogo") === "true" ? null : current.logoUrl
    if (file instanceof File && file.size > 0) logoUrl = await saveImageUpload(file, "logo", { organizationId })
    const branding = parseBranding(
      JSON.stringify({ name: formData.get("name"), color: formData.get("color"), logoUrl })
    )
    const value = JSON.stringify(branding)
    await prisma.appConfig.upsert({
      where: { key: BRANDING_KEY },
      create: { key: BRANDING_KEY, value, type: "json", description: "Identidade visual da tela de login" },
      update: { value },
    })
    updateTag("branding")
    await auditService.log({ action: "UPDATE", entity: "Branding", entityId: BRANDING_KEY, organizationId, userId, newData: { ...branding } })
    return { success: true as const, branding }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
