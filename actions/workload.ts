"use server"

import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"

const goalSchema = z.coerce.number().min(0).max(744)

export async function setAnalystHourGoal(analystId: string, hours: string) {
  const { organizationId } = await requirePermission("analysts", "update")
  const parsed = goalSchema.safeParse(hours.replace(",", "."))
  if (!parsed.success) return { success: false, error: "Informe as horas do mês (0 a 744)" }
  const goal = parsed.data || null
  const { count } = await prisma.analyst.updateMany({
    where: { id: analystId, organizationId, deletedAt: null },
    data: { monthlyHourGoal: goal },
  })
  if (!count) return { success: false, error: "Analista não encontrado" }
  await auditService.log({ action: "UPDATE", entity: "Analyst", entityId: analystId, newData: { monthlyHourGoal: goal } })
  return { success: true }
}
