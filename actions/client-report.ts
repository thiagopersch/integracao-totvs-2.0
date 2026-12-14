"use server"

// Data of the monthly report; the document itself is rendered in the browser.

import { z } from "zod"
import { requireClientDashboard } from "@/lib/client-dashboard-guard"
import { REPORT_SECTIONS } from "@/lib/client-report/types"
import { getDemandAnalystScope } from "@/lib/demand-scope"
import { prisma } from "@/lib/prisma"
import { hasPermission } from "@/lib/permissions"
import { rateLimit } from "@/lib/rate-limiter"
import { auditService } from "@/services/audit.service"
import { clientReportService } from "@/services/client-report.service"

const reportSchema = z.object({
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),
  sections: z.array(z.enum(REPORT_SECTIONS)).min(1, "Escolha ao menos uma seção").max(REPORT_SECTIONS.length),
  samples: z.boolean(),
  branchId: z.string().uuid().optional(),
})

export async function generateClientReport(clientId: string, input: unknown) {
  const ctx = await requireClientDashboard(clientId)
  const parsed = reportSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
  if (!(await rateLimit(`client-report:${ctx.userId}`, 60_000, 10)).allowed) {
    return { success: false as const, error: "Muitos relatórios em pouco tempo. Aguarde um minuto." }
  }
  const can = (resource: string, action = "read") => hasPermission(ctx.permissions, resource, action)
  const { month, sections, samples, branchId } = parsed.data
  const branch = branchId
    ? await prisma.branch.findFirst({
        where: { id: branchId, organizationId: ctx.organizationId, clientId, deletedAt: null },
        select: { id: true, name: true },
      })
    : null
  if (branchId && !branch) return { success: false as const, error: "Filial não encontrada neste cliente" }
  const report = await clientReportService.build(
    ctx.organizationId,
    ctx.client,
    // Fixed order, whatever order the choices arrived in.
    {
      month: { year: Number(month.slice(0, 4)), month: Number(month.slice(5)) },
      sections: REPORT_SECTIONS.filter((s) => sections.includes(s)),
      samples,
      branch,
    },
    {
      logs: can("ps_log_analysis", "execute"),
      soap: can("soap", "history"),
      backups: can("backups"),
      demands: can("demands"),
      contracts: can("contracts"),
      finance: can("analysts") && can("contracts") && can("expenses"),
      analystScope: can("demands") ? ((await getDemandAnalystScope(ctx)) ?? null) : null,
    }
  )
  await auditService.log({
    action: "CREATE",
    entity: "ClientReport",
    entityId: clientId,
    newData: { month, sections, samples, branch: branch?.name },
    notify: false,
  })
  return { success: true as const, report }
}
