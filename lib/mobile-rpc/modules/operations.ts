import {
  createContract,
  updateContract,
  deleteContract,
  bulkDeleteContracts,
  resendContractUsageNotification,
  listContractExtraHours,
  addContractExtraHours,
  deleteContractExtraHours,
} from "@/actions/contracts"
import { listAllClients } from "@/actions/admin/clients"
import { bulkDeleteExpenses } from "@/actions/expenses"
import { listAllAnalysts } from "@/actions/analysts"
import { getDemandPeriodOptions, getDemandDeleteImpact, bulkUpdateDemands, bulkDeleteDemands } from "@/actions/demands"
import { exportDemandsXlsx, getDemandExportData } from "@/actions/export"
import { commitDemandImport, parseDemandImport } from "@/actions/import"
import { demandsPdfBase64 } from "@/lib/demands-pdf"
import type { ExportPeriod } from "@/lib/export-period"
import type { BulkUpdateDemandInput } from "@/schemas/demand.schema"
import { listContracts } from "@/queries/contracts"
import { formatMonthLabel, monthForPeriod } from "@/lib/contract-usage"
import { listParams, monthArg, periodArg, rpc, str, strList, type RpcModule } from "../define"

const EXPORT_KINDS = new Set(["yearMonth", "last7days", "last15days", "lastMonth", "last6months", "lastYear", "custom"])
const YMD = /^\d{4}-\d{2}-\d{2}$/

/** The export period of the web's ExportPeriodSelect ({ kind, ... }) — null = all periods. */
function exportPeriodArg(value: unknown): ExportPeriod | null {
  if (!value || typeof value !== "object") return null
  const v = value as { kind?: unknown; period?: unknown; from?: unknown; to?: unknown }
  if (typeof v.kind !== "string" || !EXPORT_KINDS.has(v.kind)) return null
  if (v.kind === "yearMonth") {
    const period = periodArg(v.period)
    return period ? { kind: "yearMonth", period } : null
  }
  if (v.kind === "custom") {
    return typeof v.from === "string" && typeof v.to === "string" && YMD.test(v.from) && YMD.test(v.to)
      ? { kind: "custom", from: v.from, to: v.to }
      : null
  }
  return { kind: v.kind } as ExportPeriod
}

/** Operação — same reads and actions as app/(dashboard)/operations/<x>/page.tsx. */
export const operations: RpcModule = {
  // Despesas — bulk delete of the web table (the single create / edit / delete are REST routes).
  "expenses.bulkDelete": rpc(["expenses", "delete"], (_ctx, ids: unknown) => bulkDeleteExpenses(strList(ids))),

  // Contratos: consumption of the selected month (current month for a year-only / no period).
  "contracts.list": rpc(["contracts", "read"], async (ctx, params: unknown, period: unknown) => {
    const usageMonth = monthForPeriod(periodArg(period))
    const result = await listContracts(listParams(params), ctx.organizationId, ctx.allowedClientIds, usageMonth)
    return { ...result, usageMonth, usageMonthLabel: formatMonthLabel(usageMonth) }
  }),
  "contracts.periodOptions": rpc(["contracts", "read"], () => getDemandPeriodOptions()),
  "contracts.clientOptions": rpc(["contracts", "read"], () => listAllClients()),
  "contracts.analystOptions": rpc(["contracts", "read"], () => listAllAnalysts()),
  "contracts.create": rpc(["contracts", "create"], (_ctx, form: FormData) => createContract(form), { form: [0] }),
  "contracts.update": rpc(
    ["contracts", "update"],
    (_ctx, id: unknown, form: FormData) => updateContract(str(id), form),
    {
      form: [1],
    }
  ),
  "contracts.delete": rpc(["contracts", "delete"], (_ctx, id: unknown) => deleteContract(str(id))),
  "contracts.bulkDelete": rpc(["contracts", "delete"], (_ctx, ids: unknown) => bulkDeleteContracts(strList(ids))),
  "contracts.resendUsage": rpc(["contracts", "update"], (_ctx, id: unknown, month: unknown) =>
    resendContractUsageNotification(str(id), monthArg(month))
  ),
  "contracts.extraHours": rpc(["contracts", "read"], (_ctx, id: unknown, period: unknown) =>
    listContractExtraHours(str(id), str(period))
  ),
  "contracts.addExtraHours": rpc(["contracts", "update"], (_ctx, form: FormData) => addContractExtraHours(form), {
    form: [0],
  }),
  "contracts.deleteExtraHours": rpc(["contracts", "update"], (_ctx, id: unknown) => deleteContractExtraHours(str(id))),

  // Demandas (what the app's REST routes don't cover): links shown before deleting, bulk edit/delete,
  // export (XLSX / PDF — the web needs reports:read too) and the spreadsheet import with review.
  "demands.deleteImpact": rpc(["demands", "delete"], (_ctx, ids: unknown) => getDemandDeleteImpact(strList(ids))),
  "demands.bulkUpdate": rpc(["demands", "update"], (_ctx, ids: unknown, input: unknown) =>
    bulkUpdateDemands(strList(ids), (input && typeof input === "object" ? input : {}) as BulkUpdateDemandInput)
  ),
  "demands.bulkDelete": rpc(["demands", "delete"], (_ctx, ids: unknown) => bulkDeleteDemands(strList(ids))),
  "demands.exportXlsx": rpc(["reports", "read"], (_ctx, clientIds: unknown, period: unknown, branchIds: unknown) =>
    exportDemandsXlsx(strList(clientIds), exportPeriodArg(period), strList(branchIds))
  ),
  "demands.exportPdf": rpc(
    ["reports", "read"],
    async (_ctx, clientIds: unknown, period: unknown, label: unknown, generatedAt: unknown, branchIds: unknown) => {
      const result = await getDemandExportData(strList(clientIds), exportPeriodArg(period), strList(branchIds))
      if (!result.success) return result
      return {
        success: true as const,
        base64: demandsPdfBase64(
          result,
          str(label).slice(0, 500) || "Todos os clientes existentes",
          str(generatedAt).slice(0, 40)
        ),
        fileName: `demandas-${new Date().toISOString().slice(0, 10)}.pdf`,
      }
    }
  ),
  "demands.parseImport": rpc(["demands", "create"], (_ctx, form: FormData) => parseDemandImport(form), { form: [0] }),
  "demands.commitImport": rpc(["demands", "create"], (_ctx, input: unknown) => commitDemandImport(input)),
}
