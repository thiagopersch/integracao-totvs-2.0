/**
 * Rubeus (web rubeus/*): the tools of the portal admin session, saved accounts, generation history
 * and the renderers of their results. The portal cookie arrives with each call, goes straight to
 * the web's action and is never stored (the app keeps it only while the screen is open).
 */
import {
  createRubeusCredential,
  deleteRubeusCredential,
  getRubeusCredentials,
  listUsableRubeusCredentials,
  setRubeusCredentialActive,
  testRubeusCredential,
  updateRubeusCredential,
} from "@/actions/admin/rubeus-credentials"
import { listComparePortals } from "@/actions/integrations/ps-compare"
import { fetchStageDocumentation, listSelectiveProcessStages } from "@/actions/integrations/ps-docs"
import {
  finalizeFichaAutomationRun,
  getFichaAutomationAvailability,
  runAutomationCheck,
  startFichaAutomationRun,
} from "@/actions/integrations/ps-ficha-automation"
import { testFichaPageReachability } from "@/actions/integrations/ps-ficha-test"
import { fetchComponentDetail } from "@/actions/integrations/ps-field-search"
import { fetchPortalOverview, listPortalsSelectiveProcesses } from "@/actions/integrations/ps-portal-docs"
import {
  fetchLogPortals,
  fetchLogProcesses,
  fetchRubeusLogDetail,
  searchRubeusLogs,
} from "@/actions/integrations/rubeus-logs"
import { getSentenceSql, getSqlDocsPageData } from "@/actions/integrations/sql-docs"
import {
  deleteRubeusGeneration,
  getRubeusGeneration,
  listRubeusClients,
  saveRubeusGeneration,
  type SaveRubeusGenerationInput,
} from "@/actions/rubeus-history"
import {
  getRubeusRoutine,
  runRubeusRoutine,
  saveRubeusRoutineSettings,
  setRubeusRoutineClients,
} from "@/actions/rubeus-routine"
import { getStoredLogDetails, listStoredLogs, saveStoredLogDetail, storeSearchedLogs, syncStoredLogs } from "@/actions/rubeus-log-store"
import { POST as downloadLogFile } from "@/app/api/rubeus-logs/file/route"
import { MobileApiError } from "@/lib/mobile-api"
import { PS_STRUCTURE_GRANTS } from "@/lib/ps-docs/api-helpers"
import { buildCompareWorkbook, compareFileName } from "@/lib/ps-compare/checklist-xlsx"
import { compareProcesses, summarize, toChecklistRows } from "@/lib/ps-compare/compare"
import { STATUS_LABELS } from "@/lib/ps-compare/labels"
import type { CompareResult, CompareSide } from "@/lib/ps-compare/types"
import {
  buildQuery,
  searchPortalOverview,
  searchProcessDoc,
  searchStandaloneContainer,
  type FieldSearchHit,
} from "@/lib/ps-docs/field-search"
import { hitsToMarkdown, hitsToSheetRows, hitsToText } from "@/lib/ps-docs/field-search-export"
import type { SweepEvent } from "@/lib/ps-docs/field-search-stream"
import { auditRowsToSheetRows, type TotvsFieldAuditRow } from "@/lib/ps-docs/totvs-field-audit"
import { parseCookieString } from "@/lib/ps-docs/credential"
import { docDocx, docMarkdown, docStandaloneHtml } from "@/lib/ps-docs/doc-exports"
import { slugify } from "@/lib/ps-docs/download-utils"
import { extractLogicTrails, extractPortalLogicTrails } from "@/lib/ps-docs/logic-trail"
import {
  DEFAULT_DOC_OPTIONS,
  DEFAULT_STYLE,
  type DocOptions,
  type DocumentacaoPS,
  type PortalOverviewSpec,
  type StyleConfig,
} from "@/lib/ps-docs/types"
import { buildLogExport, exportValueText, LOG_EXPORT_FIELDS, toTsv, type LogExportFieldKey } from "@/lib/rubeus-logs/format"
import type { RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"
import { buildRowsPdf } from "@/lib/table-export"
import { loadXlsx, styleSheet } from "@/lib/sheet-style"
import { RUBEUS_TOOLS } from "@/lib/rubeus-history/tools"
import { readSqlUpload } from "@/lib/sql-docs/read-sql-upload"
import { DEFAULT_SQL_DOC_OPTIONS, type SqlDocOptions, type SqlDocument } from "@/lib/sql-docs/types"
import { analyzeSqlQuerySchema } from "@/schemas/sql-docs.schema"
import { sqlDocsService } from "@/services/sql-docs.service"
import { rowsToXlsx } from "../sheet"
import { listParams, rpc, str, strList, type Grant, type RpcModule } from "../define"

const structure: Grant = { anyOf: PS_STRUCTURE_GRANTS as [string, string][] }
/** Any Rubeus tool: the pieces shared by all of them (client picker, history). */
const anyTool: Grant = { anyOf: RUBEUS_TOOLS.map((t) => [t.resource, "execute"] as const) }

const credentials = (cookie: unknown) => parseCookieString(str(cookie))
const object = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>

/** The same results the web renders in the browser, rendered here for the app (preview and files). */
type RenderInput = {
  docs?: DocumentacaoPS[]
  overview?: PortalOverviewSpec
  style?: Partial<StyleConfig>
  options?: Partial<DocOptions>
  pageTitle?: string
  sql?: SqlDocument
  sqlOptions?: Partial<SqlDocOptions>
}
type Format = "html" | "md" | "docx"

async function render(kind: string, format: Format, input: RenderInput): Promise<{ name: string; text?: string; base64?: string }> {
  const style = { ...DEFAULT_STYLE, ...input.style }
  const options = { ...DEFAULT_DOC_OPTIONS, ...input.options }
  const docs = Array.isArray(input.docs) ? input.docs : []
  const base64 = async (blob: Blob) => Buffer.from(await blob.arrayBuffer()).toString("base64")
  const invalid = () => new MobileApiError(422, "VALIDATION", "Nada para gerar.")

  if (kind === "doc") {
    if (!docs.length) throw invalid()
    const file = docs.length === 1 ? `mapeamento-ps-${slugify(docs[0].tituloPortal)}` : "processos-seletivos"
    if (format === "docx") return { name: `${file}.docx`, base64: await base64(await docDocx(docs, style, options)) }
    if (format === "md") return { name: `${file}.md`, text: docs.map((d) => docMarkdown(d, options)).join("\n\n") }
    return { name: `${file}.html`, text: docStandaloneHtml(docs, style, options, input.pageTitle) }
  }

  if (kind === "overview") {
    const overview = input.overview
    if (!overview) throw invalid()
    const file = `portal-${slugify(overview.geral.nome)}`
    if (format === "docx") {
      const { buildPortalOverviewDocx } = await import("@/lib/ps-docs/export-docx")
      return { name: `${file}.docx`, base64: await base64(await buildPortalOverviewDocx(overview, style, options)) }
    }
    if (format === "md") {
      const { portalOverviewToMarkdown } = await import("@/lib/ps-docs/export-markdown")
      return { name: `${file}.md`, text: portalOverviewToMarkdown(overview, options) }
    }
    const { renderPortalOverviewStandaloneHtml } = await import("@/lib/ps-docs/render-html")
    return { name: `${file}.html`, text: renderPortalOverviewStandaloneHtml(overview, style, options) }
  }

  if (kind === "logic") {
    // From a generated process, or from a portal's overview.
    const model = docs[0]
      ? extractLogicTrails(docs[0])
      : input.overview
        ? { tituloPortal: input.overview.geral.nome, idPs: String(input.overview.idPortal), trilhas: extractPortalLogicTrails(input.overview) }
        : null
    if (!model) throw invalid()
    const file = `trilhas-logica-${slugify(model.tituloPortal)}`
    if (format === "docx") {
      const { buildLogicTrailDocx } = await import("@/lib/ps-docs/logic-trail-docx")
      return { name: `${file}.docx`, base64: await base64(await buildLogicTrailDocx(model, style)) }
    }
    if (format === "md") {
      const { logicTrailToMarkdown } = await import("@/lib/ps-docs/logic-trail-markdown")
      return { name: `${file}.md`, text: logicTrailToMarkdown(model) }
    }
    const { renderLogicTrailStandaloneHtml } = await import("@/lib/ps-docs/logic-trail-html")
    return { name: `${file}.html`, text: renderLogicTrailStandaloneHtml(model, style) }
  }

  if (kind === "sql") {
    const doc = input.sql
    if (!doc?.entries?.length) throw invalid()
    const opts = { ...DEFAULT_SQL_DOC_OPTIONS, ...input.sqlOptions }
    const file = `mapeamento-consultas-${slugify(doc.title) || "sql"}`
    if (format === "docx") {
      const { buildSqlDocDocx } = await import("@/lib/sql-docs/export-sql-doc-docx")
      return { name: `${file}.docx`, base64: await base64(await buildSqlDocDocx(doc, style, opts)) }
    }
    if (format === "md") {
      const { sqlDocToMarkdown } = await import("@/lib/sql-docs/export-sql-doc-markdown")
      return { name: `${file}.md`, text: sqlDocToMarkdown(doc, opts) }
    }
    const { renderSqlDocStandaloneHtml } = await import("@/lib/sql-docs/render-sql-doc-html")
    return { name: `${file}.html`, text: renderSqlDocStandaloneHtml(doc, style, opts) }
  }

  throw new MobileApiError(422, "VALIDATION", "Tipo de documento desconhecido.")
}

export const rubeus: RpcModule = {
  "rubeus.clients": rpc(anyTool, () => listRubeusClients()),
  "rubeus.savedAccounts": rpc(["rubeus_credentials", "use"], () => listUsableRubeusCredentials()),
  "rubeus.saveGeneration": rpc(anyTool, (_ctx, input: unknown) => saveRubeusGeneration(input as SaveRubeusGenerationInput)),
  "rubeus.generation": rpc(anyTool, (_ctx, id: unknown) => getRubeusGeneration(str(id))),
  "rubeus.deleteGeneration": rpc(anyTool, (_ctx, id: unknown) => deleteRubeusGeneration(str(id))),

  // Portal structure (docs, logic trails, compare).
  "rubeus.portals": rpc(structure, (_ctx, cookie: unknown) => listComparePortals({ credentials: credentials(cookie) })),
  "rubeus.processes": rpc(structure, (_ctx, cookie: unknown, idPortals: unknown) =>
    listPortalsSelectiveProcesses({ credentials: credentials(cookie), idPortals: strList(idPortals) })
  ),
  "rubeus.stages": rpc(structure, (_ctx, cookie: unknown, input: unknown) => {
    const { idPortal, idPs, crmDomain } = object(input)
    return listSelectiveProcessStages({
      credentials: credentials(cookie),
      idPortal: str(idPortal),
      idPs: str(idPs),
      crmDomain: str(crmDomain).trim() || undefined,
    })
  }),
  "rubeus.stage": rpc(structure, (_ctx, cookie: unknown, input: unknown) =>
    fetchStageDocumentation({
      ...(object(input) as Omit<Parameters<typeof fetchStageDocumentation>[0], "credentials">),
      credentials: credentials(cookie),
    })
  ),
  "rubeus.portalOverview": rpc(structure, (_ctx, cookie: unknown, input: unknown) => {
    const { idPortal, localId } = object(input)
    return fetchPortalOverview({ credentials: credentials(cookie), idPortal: str(idPortal), localId: str(localId) || undefined })
  }),
  "rubeus.render": rpc(anyTool, (_ctx, kind: unknown, format: unknown, input: unknown) =>
    render(str(kind), (["html", "md", "docx"].includes(str(format)) ? str(format) : "html") as Format, object(input) as RenderInput)
  ),

  // Comparar processos (rubeus/compare): the web compares in the browser, the app asks here.
  "rubeus.compare.run": rpc(["ps_compare", "execute"], (_ctx, a: unknown, b: unknown, sides: unknown) => {
    const { a: sideA, b: sideB } = object(sides) as { a?: Partial<CompareSide>; b?: Partial<CompareSide> }
    return { result: compareProcesses(a as DocumentacaoPS, b as DocumentacaoPS, { a: sideA, b: sideB }) }
  }),
  "rubeus.compare.checklist": rpc(["ps_compare", "execute"], (_ctx, result: unknown) => {
    const value = result as CompareResult
    return { rows: toChecklistRows(value), summary: summarize(value), labels: STATUS_LABELS }
  }),
  "rubeus.compare.export": rpc(["ps_compare", "execute"], async (_ctx, result: unknown, checked: unknown) => {
    const value = result as CompareResult
    const out = await buildCompareWorkbook(value, new Set(strList(checked)))
    return { name: compareFileName(value), base64: Buffer.from(out).toString("base64") }
  }),

  // Buscar elementos (rubeus/field-search). The app keeps the structure it read (NDJSON events of
  // /stream/ps-field-search) in memory and sends it in batches, so a new term never re-reads Rubeus.
  "rubeus.search.run": rpc(["ps_field_search", "execute"], (_ctx, events: unknown, term: unknown, exact: unknown, portal: unknown) => {
    const q = buildQuery(str(term), exact === true)
    if (!q.norm) throw new MobileApiError(422, "VALIDATION", "Informe o que buscar.")
    const list = (Array.isArray(events) ? events : []) as SweepEvent[]
    const hits = list.flatMap((event): FieldSearchHit[] => {
      if (event.type === "overview") return searchPortalOverview(event.spec, event.portal, q)
      if (event.type === "source") return searchProcessDoc(event.source, q)
      if (event.type === "standalone") return event.containers.flatMap((c) => searchStandaloneContainer(c, str(portal), q))
      return []
    })
    return { hits }
  }),
  "rubeus.search.detail": rpc(["ps_field_search", "execute"], (_ctx, cookie: unknown, input: unknown) =>
    fetchComponentDetail({
      ...(object(input) as Omit<Parameters<typeof fetchComponentDetail>[0], "credentials">),
      credentials: credentials(cookie),
    })
  ),
  "rubeus.search.export": rpc(["ps_field_search", "execute"], async (_ctx, format: unknown, data: unknown, term: unknown) => {
    const hits = (Array.isArray(data) ? data : []) as FieldSearchHit[]
    if (!hits.length) throw new MobileApiError(422, "VALIDATION", "Nada para exportar.")
    const file = `buscar-elementos-${slugify(str(term)) || "resultado"}`
    if (str(format) === "md") return { name: `${file}.md`, text: hitsToMarkdown(hits, str(term)) }
    if (str(format) === "text") return { name: `${file}.txt`, text: hitsToText(hits, str(term)) }
    const includePortal = new Set(hits.map((h) => h.portal)).size > 1
    return { name: `${file}.xlsx`, base64: await rowsToXlsx(hitsToSheetRows(hits, { includePortal }), "Ocorrências") }
  }),
  "rubeus.search.exportAudit": rpc(["ps_field_search", "execute"], async (_ctx, rows: unknown) => {
    const list = (Array.isArray(rows) ? rows : []) as TotvsFieldAuditRow[]
    if (!list.length) throw new MobileApiError(422, "VALIDATION", "Nada para exportar.")
    return { name: "integracao-totvs-campos.xlsx", base64: await rowsToXlsx(auditRowsToSheetRows(list), "Campos") }
  }),

  // Análise de logs (rubeus/log-analysis).
  "rubeus.logs.portals": rpc(["ps_log_analysis", "execute"], (_ctx, cookie: unknown) =>
    fetchLogPortals({ credentials: credentials(cookie) })
  ),
  "rubeus.logs.processes": rpc(["ps_log_analysis", "execute"], (_ctx, cookie: unknown, portalIds: unknown) =>
    fetchLogProcesses({ credentials: credentials(cookie), portalIds: strList(portalIds) })
  ),
  "rubeus.logs.search": rpc(["ps_log_analysis", "execute"], (_ctx, cookie: unknown, input: unknown) =>
    searchRubeusLogs({
      ...(object(input) as Omit<Parameters<typeof searchRubeusLogs>[0], "credentials">),
      credentials: credentials(cookie),
    })
  ),
  "rubeus.logs.detail": rpc(["ps_log_analysis", "execute"], (_ctx, cookie: unknown, categoriesId: unknown, id: unknown) =>
    fetchRubeusLogDetail({ credentials: credentials(cookie), categoriesId: str(categoriesId), id: Number(id) })
  ),
  // Stored logs of the client (no cookie involved).
  "rubeus.logs.store": rpc(["ps_log_analysis", "execute"], (_ctx, clientId: unknown, logs: unknown) =>
    storeSearchedLogs({ clientId: str(clientId), logs: logs as RubeusLogRow[] })
  ),
  "rubeus.logs.sync": rpc(["ps_log_analysis", "execute"], (_ctx, clientId: unknown, logs: unknown) =>
    syncStoredLogs({ clientId: str(clientId), logs: logs as RubeusLogRow[] })
  ),
  "rubeus.logs.saveDetail": rpc(["ps_log_analysis", "execute"], (_ctx, clientId: unknown, detail: unknown) =>
    saveStoredLogDetail({ clientId: str(clientId), detail: detail as RubeusLogDetail })
  ),
  "rubeus.logs.stored": rpc(["ps_log_analysis", "execute"], (_ctx, clientId: unknown, filter: unknown) =>
    listStoredLogs({ clientId: str(clientId), filter: object(filter) })
  ),
  "rubeus.logs.storedDetails": rpc(["ps_log_analysis", "execute"], (_ctx, clientId: unknown, ids: unknown) =>
    getStoredLogDetails({ clientId: str(clientId), ids: (Array.isArray(ids) ? ids : []).map(Number) })
  ),
  // "Baixar arquivo": the web route downloads the signed link (only Rubeus' log bucket).
  "rubeus.logs.file": rpc(["ps_log_analysis", "execute"], async (_ctx, url: unknown, fileName: unknown) => {
    const response = await downloadLogFile(
      new Request("http://internal/api/rubeus-logs/file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: str(url), fileName: str(fileName) }),
      })
    )
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      throw new MobileApiError(422, "VALIDATION", data?.error ?? "Não foi possível baixar o arquivo.")
    }
    return { name: `${str(fileName).replace(/\.txt$/, "")}.txt`, text: await response.text() }
  }),
  "rubeus.logs.exportFields": rpc(["ps_log_analysis", "execute"], () =>
    LOG_EXPORT_FIELDS.map(({ key, label, group }) => ({ key, label, group }))
  ),
  "rubeus.logs.export": rpc(["ps_log_analysis", "execute"], async (_ctx, input: unknown) => {
    const { format, rows, details, keys, subtitle } = object(input) as {
      format?: string
      rows?: RubeusLogRow[]
      details?: RubeusLogDetail[]
      keys?: LogExportFieldKey[]
      subtitle?: string
    }
    if (!rows?.length || !keys?.length) throw new MobileApiError(422, "VALIDATION", "Nada para exportar.")
    const data = buildLogExport(rows, new Map((details ?? []).map((d) => [d.id, d])), keys)
    const text = data.rows.map((r) => r.map(exportValueText))
    const file = `logs-rubeus-${new Date().toISOString().slice(0, 10)}`
    if (format === "tsv") return { name: `${file}.tsv`, text: toTsv(data.headers, text) }
    if (format === "pdf") {
      const cut = (v: string | number) => (typeof v === "string" && v.length > 500 ? `${v.slice(0, 500)}…` : v)
      const doc = await buildRowsPdf({ headers: data.headers, rows: text.map((r) => r.map(cut)) }, "Análise de logs", subtitle)
      return { name: `${file}.pdf`, base64: Buffer.from(doc.output("arraybuffer")).toString("base64") }
    }
    const XLSX = await loadXlsx()
    const sheet = XLSX.utils.aoa_to_sheet([data.headers, ...text])
    sheet["!cols"] = data.headers.map((h, i) => ({ wch: Math.min(60, Math.max(h.length, ...text.map((r) => String(r[i] ?? "").length)) + 2) }))
    if (format === "csv") return { name: `${file}.csv`, text: `\ufeff${XLSX.utils.sheet_to_csv(sheet, { FS: ";" })}` }
    // Links stay clickable in Excel, as on the web.
    data.rows.forEach((row, r) =>
      row.forEach((value, c) => {
        if (typeof value === "object") sheet[XLSX.utils.encode_cell({ r: r + 1, c })].l = { Target: value.link }
      })
    )
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, styleSheet(sheet), "Logs")
    return { name: `${file}.xlsx`, base64: Buffer.from(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer).toString("base64") }
  }),

  // Documentar consultas (rubeus/sql-docs).
  "rubeus.sqlDocs.page": rpc(["sql_docs", "execute"], () => getSqlDocsPageData()),
  "rubeus.sqlDocs.sentence": rpc(["sentences", "read"], (_ctx, id: unknown) => getSentenceSql(str(id))),
  "rubeus.sqlDocs.readFile": rpc(["sql_docs", "execute"], (_ctx, name: unknown, data: unknown) => {
    try {
      return { queries: readSqlUpload(str(name), Buffer.from(str(data), "base64")) }
    } catch (error) {
      throw new MobileApiError(422, "VALIDATION", (error as Error).message)
    }
  }),
  // Same analysis as app/api/sql-docs/analyze, answered in one piece.
  "rubeus.sqlDocs.analyze": rpc(["sql_docs", "execute"], async (ctx, input: unknown) => {
    const parsed = analyzeSqlQuerySchema.safeParse(input)
    if (!parsed.success) throw new MobileApiError(422, "VALIDATION", parsed.error.issues[0]?.message ?? "Dados inválidos")
    try {
      return { entry: await sqlDocsService.analyze(ctx.organizationId, parsed.data, () => {}) }
    } catch (error) {
      throw new MobileApiError(422, "VALIDATION", (error as Error).message)
    }
  }),

  // Testes automatizados (rubeus/form-tests).
  "rubeus.ficha.availability": rpc(["ps_ficha_test", "execute"], async () => ({
    reason: await getFichaAutomationAvailability(),
  })),
  "rubeus.ficha.page": rpc(["ps_ficha_test", "execute"], (_ctx, pageUrl: unknown) =>
    testFichaPageReachability({ pageUrl: str(pageUrl) })
  ),
  "rubeus.ficha.start": rpc(["ps_ficha_test", "execute"], (_ctx, cookie: unknown, input: unknown) => {
    const { idPortal, idPs, pageUrl, crmDomain } = object(input)
    return startFichaAutomationRun({
      credentials: credentials(cookie),
      idPortal: str(idPortal),
      idPs: str(idPs),
      pageUrl: str(pageUrl),
      crmDomain: str(crmDomain) || undefined,
    })
  }),
  // A failed check is a result, not a failed call: it goes back whole.
  "rubeus.ficha.check": rpc(["ps_ficha_test", "execute"], async (_ctx, input: unknown) => {
    const { runId, checkId, confirmFinalSubmit } = object(input)
    return {
      check: await runAutomationCheck({
        runId: str(runId),
        checkId: str(checkId),
        confirmFinalSubmit: confirmFinalSubmit === true,
      }),
    }
  }),
  "rubeus.ficha.finalize": rpc(["ps_ficha_test", "execute"], (_ctx, runId: unknown, reason: unknown) => {
    const value = str(reason)
    return finalizeFichaAutomationRun({
      runId: str(runId),
      reason: value === "completed" || value === "stopped" ? value : "error",
    })
  }),
  "rubeus.ficha.export": rpc(["ps_ficha_test", "execute"], async (_ctx, checks: unknown, title: unknown) => {
    const list = (Array.isArray(checks) ? checks : []) as Record<string, string | undefined>[]
    if (!list.length) throw new MobileApiError(422, "VALIDATION", "Nada para exportar.")
    const rows = list.map((c) => ({
      Checagem: c.label ?? c.title ?? c.id ?? "",
      Status: c.status ?? "",
      Detalhe: c.message ?? c.resultReason ?? c.error ?? "",
    }))
    return { name: `testes-${slugify(str(title)) || "ficha"}.xlsx`, base64: await rowsToXlsx(rows, "Testes") }
  }),

  // Rotina de erros (rubeus/routine).
  "rubeusRoutine.get": rpc(["rubeus_routine", "read"], () => getRubeusRoutine()),
  "rubeusRoutine.save": rpc(["rubeus_routine", "update"], (_ctx, body: unknown) => saveRubeusRoutineSettings(body)),
  "rubeusRoutine.setClients": rpc(["rubeus_routine", "update"], (_ctx, body: unknown) => setRubeusRoutineClients(body)),
  "rubeusRoutine.run": rpc(["rubeus_routine", "execute"], (_ctx, body: unknown) => runRubeusRoutine(body)),

  // Contas Rubeus (rubeus/accounts). The saved password never comes back.
  "rubeusAccounts.list": rpc(["rubeus_credentials", "read"], (_ctx, params: unknown) => getRubeusCredentials(listParams(params))),
  "rubeusAccounts.create": rpc(["rubeus_credentials", "create"], (_ctx, body: unknown) => createRubeusCredential(body)),
  "rubeusAccounts.update": rpc(["rubeus_credentials", "update"], (_ctx, id: unknown, body: unknown) =>
    updateRubeusCredential(str(id), body)
  ),
  "rubeusAccounts.setStatus": rpc(["rubeus_credentials", "update"], (_ctx, id: unknown, active: unknown) =>
    setRubeusCredentialActive(str(id), active === true)
  ),
  "rubeusAccounts.delete": rpc(["rubeus_credentials", "delete"], (_ctx, id: unknown) => deleteRubeusCredential(str(id))),
  "rubeusAccounts.test": rpc(["rubeus_credentials", "update"], (_ctx, id: unknown) => testRubeusCredential(str(id))),
}
