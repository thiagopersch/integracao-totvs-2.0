import {
  createClient,
  updateClient,
  deleteClient,
  restoreClient,
  setClientStatus,
  bulkDeleteClients,
  listAllClients,
} from "@/actions/admin/clients"
import {
  getClientDashboardOverview,
  getClientDashboardIntegrations,
  getClientDashboardDemands,
  getClientDashboardContracts,
  getClientDashboardProjects,
  getClientDashboardFinance,
  getClientDashboardHealth,
} from "@/actions/client-dashboard"
import { getClientTimeline, getClientTimelineChart, addClientNote, deleteClientNote } from "@/actions/client-timeline"
import { getClientErrors, getClientErrorGroup, setClientErrorStatus } from "@/actions/client-errors"
import { generateClientReport } from "@/actions/client-report"
import { countStoredLogs, deleteStoredLogs, getStoredLogDetails, listStoredLogs } from "@/actions/rubeus-log-store"
import { deleteRubeusGeneration, getRubeusGeneration } from "@/actions/rubeus-history"
import { listClientRubeusGenerations } from "@/queries/rubeus-history"
import { RUBEUS_TOOLS } from "@/lib/rubeus-history/tools"
import { buildClientReportDocx } from "@/lib/client-report/export-docx"
import {
  clientReportToMarkdown,
  renderClientReportFragment,
  renderClientReportStandaloneHtml,
} from "@/lib/client-report/render"
import { DEFAULT_STYLE, type CodeStyle } from "@/lib/ps-docs/types"
import { listClients, getClientById } from "@/queries/admin/clients"
import { listClientIdsMissingContractType } from "@/queries/contracts"
import { hasPermission } from "@/lib/permissions"
import type { Period } from "@/lib/period"
import { branchesOfClient } from "@/lib/branches"
import { listAllBranches } from "@/actions/branches"
import { listParams, rpc, str, strList, type RpcModule } from "../define"

const period = (value: unknown): Period | null => (value && typeof value === "object" ? (value as Period) : null)

/** Cadastros › Clientes — app/(dashboard)/registry/clients (list, form, dashboard). */
export const clients: RpcModule = {
  /** The list, each row flagged when it has a contract without type (same two reads as the page). */
  "clients.list": rpc(["clients", "read"], async (ctx, params: unknown) => {
    const [pending, page] = await Promise.all([
      listClientIdsMissingContractType(ctx.organizationId, ctx.allowedClientIds),
      listClients(listParams(params), ctx.organizationId, ctx.allowedClientIds),
    ])
    const flagged = hasPermission(ctx.permissions, "contracts", "update") ? new Set(pending) : new Set<string>()
    return { ...page, data: page.data.map((row) => ({ ...row, pendingContractType: flagged.has(row.id) })) }
  }),
  "clients.all": rpc(["clients", "read"], () => listAllClients()),
  /** One client + what this user may open from its dashboard (the page's `access`). */
  "clients.get": rpc(["clients", "read"], async (ctx, id: unknown) => {
    const client = await getClientById(str(id), ctx.organizationId, ctx.allowedClientIds)
    if (!client) return null
    const can = (resource: string, action = "read") => hasPermission(ctx.permissions, resource, action)
    return {
      client,
      // Filial picker of the dashboard header (overview, demands and the monthly report).
      branches: branchesOfClient(await listAllBranches(), client.id).map((b) => ({ id: b.id, name: b.name, color: b.color })),
      access: {
        dashboard: can("client_dashboard", "view"),
        demands: can("demands"),
        contracts: can("contracts"),
        projects: can("projects"),
        finance: can("analysts") && can("contracts") && can("expenses"),
        integrations: can("soap", "history") || can("backups") || can("integrations", "execute") || can("share_links"),
        logs: can("ps_log_analysis", "execute"),
        agenda: can("agenda"),
        history: can("clients"),
      },
    }
  }),
  "clients.create": rpc(["clients", "create"], (_ctx, form: FormData) => createClient(form), { form: [0] }),
  "clients.update": rpc(["clients", "update"], (_ctx, id: unknown, form: FormData) => updateClient(str(id), form), {
    form: [1],
  }),
  "clients.setStatus": rpc(["clients", "update"], (_ctx, id: unknown, status: unknown) =>
    setClientStatus(str(id), status === true)
  ),
  "clients.delete": rpc(["clients", "delete"], (_ctx, id: unknown) => deleteClient(str(id))),
  "clients.restore": rpc(["clients", "update"], (_ctx, id: unknown) => restoreClient(str(id))),
  "clients.bulkDelete": rpc(["clients", "delete"], (_ctx, ids: unknown) => bulkDeleteClients(strList(ids))),

  // Dashboard tabs (each action re-checks client_dashboard:view + client scope + the tab's grant).
  "clients.overview": rpc(["clients", "read"], (_ctx, id: unknown, branchId: unknown) =>
    getClientDashboardOverview(str(id), str(branchId) || null)
  ),
  "clients.health": rpc(["clients", "read"], (_ctx, id: unknown) => getClientDashboardHealth(str(id))),
  "clients.integrations": rpc(["clients", "read"], (_ctx, id: unknown, p: unknown) =>
    getClientDashboardIntegrations(str(id), period(p))
  ),
  "clients.demands": rpc(["clients", "read"], (_ctx, id: unknown, p: unknown, branchId: unknown) =>
    getClientDashboardDemands(str(id), period(p), str(branchId) || null)
  ),
  "clients.contracts": rpc(["clients", "read"], (_ctx, id: unknown, p: unknown) =>
    getClientDashboardContracts(str(id), period(p))
  ),
  "clients.projects": rpc(["clients", "read"], (_ctx, id: unknown) => getClientDashboardProjects(str(id))),
  "clients.finance": rpc(["clients", "read"], (_ctx, id: unknown, p: unknown) =>
    getClientDashboardFinance(str(id), period(p))
  ),
  "clients.timeline": rpc(["clients", "read"], (_ctx, id: unknown, input: unknown) =>
    getClientTimeline(str(id), input)
  ),
  "clients.timelineChart": rpc(["clients", "read"], (_ctx, id: unknown, input: unknown) =>
    getClientTimelineChart(str(id), input)
  ),
  "clients.addNote": rpc(["clients", "update"], (_ctx, id: unknown, input: unknown) => addClientNote(str(id), input)),
  "clients.deleteNote": rpc(["clients", "update"], (_ctx, id: unknown, noteId: unknown) =>
    deleteClientNote(str(id), str(noteId))
  ),
  "clients.errors": rpc(["clients", "read"], (_ctx, id: unknown, p: unknown) => getClientErrors(str(id), period(p))),
  "clients.errorGroup": rpc(["clients", "read"], (_ctx, id: unknown, groupId: unknown) =>
    getClientErrorGroup(str(id), str(groupId))
  ),
  "clients.setErrorStatus": rpc(["clients", "read"], (_ctx, id: unknown, input: unknown) =>
    setClientErrorStatus(str(id), input)
  ),
  /** Monthly report, rendered here (the web renders in the browser): preview, .html, .docx, markdown. */
  "clients.report": rpc(["clients", "read"], async (_ctx, id: unknown, input: unknown, style: unknown) => {
    const result = await generateClientReport(str(id), input)
    if (!result.success) return result
    const codeStyle: CodeStyle = style === "escuro" ? "escuro" : "claro"
    const docx = await buildClientReportDocx(result.report, DEFAULT_STYLE, codeStyle)
    return {
      success: true as const,
      title: result.report.title,
      preview: renderClientReportFragment(result.report, DEFAULT_STYLE, codeStyle),
      html: renderClientReportStandaloneHtml(result.report, DEFAULT_STYLE, codeStyle),
      markdown: clientReportToMarkdown(result.report),
      docxBase64: Buffer.from(await docx.arrayBuffer()).toString("base64"),
    }
  }),
  /** Histórico de gerações: the tools this user can run and their saved generations (history page). */
  "clients.generations": rpc(["clients", "read"], async (ctx, id: unknown) => {
    const clientId = str(id)
    if (!ctx.allowedClientIds.includes(clientId)) return null
    const tools = RUBEUS_TOOLS.filter((t) => hasPermission(ctx.permissions, t.resource, "execute"))
    const allowed = new Set(tools.map((t) => t.tool))
    const generations = await listClientRubeusGenerations(clientId, ctx.organizationId)
    return {
      tools: tools.map((t) => ({ tool: t.tool, label: t.label })),
      generations: generations
        .filter((g) => allowed.has(g.tool))
        .map((g) => ({
          id: g.id,
          tool: g.tool,
          title: g.title,
          createdAt: g.createdAt,
          userName: g.user?.name ?? null,
        })),
    }
  }),
  "clients.generation": rpc(["clients", "read"], (_ctx, id: unknown) => getRubeusGeneration(str(id))),
  "clients.deleteGeneration": rpc(["clients", "read"], (_ctx, id: unknown) => deleteRubeusGeneration(str(id))),
  /** Logs do Inscrições e matrículas: stored logs, count and cleanup by filter (guards in the actions). */
  "clients.storedLogs": rpc(["ps_log_analysis", "execute"], (_ctx, id: unknown) =>
    listStoredLogs({ clientId: str(id) })
  ),
  "clients.countStoredLogs": rpc(["ps_log_analysis", "execute"], (_ctx, id: unknown, filter: unknown) =>
    countStoredLogs({ clientId: str(id), filter: (filter ?? {}) as Parameters<typeof countStoredLogs>[0]["filter"] })
  ),
  "clients.deleteStoredLogs": rpc(["ps_log_analysis", "execute"], (_ctx, id: unknown, filter: unknown) =>
    deleteStoredLogs({ clientId: str(id), filter: (filter ?? {}) as Parameters<typeof deleteStoredLogs>[0]["filter"] })
  ),
  /** What a stored Rubeus log sent and got back (errors tab → occurrence). */
  "clients.logDetail": rpc(["ps_log_analysis", "execute"], (_ctx, id: unknown, logId: unknown) =>
    getStoredLogDetails({ clientId: str(id), ids: [Number(logId)] })
  ),
}
