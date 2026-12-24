"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { assertPublicHttpUrl } from "@/lib/url-safety.server"
import { auditService } from "@/services/audit.service"
import { formMonitorService } from "@/services/form-monitor.service"

const schema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome").max(100),
  url: z.string().trim().max(2000),
  expectedText: z.string().trim().max(200),
  intervalMinutes: z.number().int().min(15, "O intervalo mínimo é de 15 minutos").max(1440),
  enabled: z.boolean(),
})

const PATH = "/rubeus/form-monitor"

export async function saveFormMonitor(input: z.input<typeof schema>) {
  const { organizationId } = await requirePermission("form_monitors", "manage")
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }
  const { id, expectedText, ...rest } = parsed.data
  try {
    await assertPublicHttpUrl(rest.url)
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
  const data = { ...rest, expectedText: expectedText || null }
  if (id) {
    const { count } = await prisma.formMonitor.updateMany({ where: { id, organizationId }, data: { ...data, failures: 0 } })
    if (!count) return { success: false as const, error: "Monitor não encontrado" }
  } else await prisma.formMonitor.create({ data: { ...data, organizationId } })
  await auditService.log({ action: id ? "UPDATE" : "CREATE", entity: "FormMonitor", entityId: id ?? organizationId, newData: data })
  revalidatePath(PATH)
  return { success: true as const }
}

export async function deleteFormMonitor(id: string) {
  const { organizationId } = await requirePermission("form_monitors", "manage")
  await prisma.formMonitor.deleteMany({ where: { id, organizationId } })
  await auditService.log({ action: "DELETE", entity: "FormMonitor", entityId: id })
  revalidatePath(PATH)
  return { success: true as const }
}

export async function checkFormMonitor(id: string) {
  const { organizationId } = await requirePermission("form_monitors", "manage")
  const monitor = await prisma.formMonitor.findFirst({ where: { id, organizationId } })
  if (!monitor) return { success: false as const, error: "Monitor não encontrado" }
  const problem = await formMonitorService.check(monitor)
  revalidatePath(PATH)
  return problem ? { success: false as const, error: problem } : { success: true as const }
}
