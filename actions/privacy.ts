"use server"

import { z } from "zod"
import { updateTag } from "@/lib/cache-invalidate"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { privacyService } from "@/services/privacy.service"

const emailSchema = z.string().trim().pipe(z.email())

export async function findPersonalData(email: string) {
  const { organizationId } = await requirePermission("privacy", "manage")
  const parsed = emailSchema.safeParse(email)
  if (!parsed.success) return { success: false as const, error: "Informe um e-mail válido" }
  const data = await privacyService.find(organizationId, parsed.data)
  // The request is recorded without the person's e-mail, so anonymizing later leaves no trace of it.
  await auditService.log({ action: "EXPORT", entity: "PersonalData", entityId: "consulta" })
  return { success: true as const, data }
}

export async function anonymizePersonalData(email: string) {
  const { organizationId } = await requirePermission("privacy", "manage")
  const parsed = emailSchema.safeParse(email)
  if (!parsed.success) return { success: false as const, error: "Informe um e-mail válido" }
  try {
    const { count, ids } = await privacyService.anonymize(organizationId, parsed.data)
    if (!count) return { success: false as const, error: "Nenhum registro com este e-mail" }
    await auditService.log({ action: "UPDATE", entity: "PersonalData", entityId: ids.join(","), newData: { anonymized: count } })
    for (const tag of ["analysts", "requesters", "users"]) updateTag(tag)
    return { success: true as const, count }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
