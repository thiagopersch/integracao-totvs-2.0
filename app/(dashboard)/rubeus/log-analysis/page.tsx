"use client"

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { format } from "date-fns"
import { AlertTriangle, ClipboardCopy, Database, Loader2, RefreshCw, ScrollText, Search, X } from "lucide-react"
import Chip from "@mui/material/Chip"
import { fetchLogCategories, fetchLogPortals, fetchLogProcesses } from "@/actions/integrations/rubeus-logs"
import { LogDetailDialog } from "@/components/rubeus-logs/log-detail-dialog"
import { buildLogColumns } from "@/components/rubeus-logs/log-columns"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import {
  getStoredLogDetails,
  listStoredLogs,
  saveStoredLogDetail,
  storeSearchedLogs,
  syncStoredLogs,
} from "@/actions/rubeus-log-store"
import type { StoredLogStatus } from "@/lib/rubeus-logs/stored"
import { LogExportDialog, type LogExportTarget } from "@/components/rubeus-logs/log-export-dialog"
import { DataTable } from "@/components/shared/data-table"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { MultiSelect } from "@/components/ui/multi-select"
import { DateRangePicker, type DateRange } from "@/components/ui/date-range-picker"
import { Field, FieldLabel } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { PsCredentials } from "@/lib/ps-docs/credential"
import { slugify } from "@/lib/ps-docs/download-utils"
import { streamLogDetails } from "@/lib/rubeus-logs/details-stream"
import { requestLogSearch } from "@/lib/rubeus-logs/search-client"
import {
  buildLogExport,
  isErrorLog,
  exportValueText,
  needsLogDetails,
  toTsv,
  type LogExportFieldKey,
  type LogExportValue,
} from "@/lib/rubeus-logs/format"
import type { LogTypeFilter, RubeusLogCategory, RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"
import { sheetHtml } from "@/lib/sheet-style"
import { exportRowsAsCsv, exportRowsAsPdf, exportRowsAsXlsx } from "@/lib/table-export"
import { toast } from "@/lib/toast"
import { LoadPortalsButton } from "@/components/ps-docs/load-portals-button"
import { usePortals, type Portal } from "@/components/ps-docs/portal-select"
import {
  PortalProcessMultiFields,
  portalTitleOf,
  useMultiProcesses,
} from "@/components/ps-docs/portal-process-multi-fields"
import { parseProcessKeys, pruneByPortals } from "@/lib/ps-docs/process-selection"
import { MissingFieldsHint } from "@/components/ps-docs/portal-process-fields"
import { missingFieldsMessage } from "@/lib/ps-docs/portal-process"
import { RubeusConnection } from "@/components/rubeus-session/rubeus-connection"
import { useDestroyOnLeave } from "@/hooks/use-destroy-on-leave"
import { NO_PORTAL_SESSION_MESSAGE } from "@/lib/rubeus-account/messages"
import { useRubeusHistory } from "@/components/rubeus-history/use-rubeus-history"
import { ResetOnNavigation } from "@/components/ps-docs/reset-on-navigation"

const TYPE_OPTIONS: { value: LogTypeFilter; label: string }[] = [
  { value: "error", label: "Erro" },
  { value: "info", label: "Info" },
  { value: "all", label: "Todos" },
]

type Process = { id: number; name: string }
/** `from`/`to` absent = no period (Rubeus returns the most recent logs). */
/** Empty `portals` = every portal (only "Buscar do banco"); empty `processes` = all of them. */
type Searched = {
  portals: Portal[]
  processes: Process[]
  from?: string
  to?: string
  type: LogTypeFilter
  minDuration: number
  /** Categories the search was narrowed to (empty/absent = every category). */
  categories?: { id: string; title: string }[]
}
/** What the history keeps — searches saved before the multi selection hold one portal and process. */
type SavedSearch = Omit<Searched, "portals" | "processes"> & {
  portals?: Portal[]
  processes?: Process[]
  portal?: Portal | null
  process?: Process | null
  /** Searches saved before the multi selection hold a single category. */
  category?: { id: string; title: string }
}

function fromSaved({ portal, process, portals, processes, category, ...rest }: SavedSearch): Searched {
  return {
    ...rest,
    categories: rest.categories ?? (category ? [category] : []),
    portals: portals ?? (portal ? [portal] : []),
    processes: processes ?? (process ? [process] : []),
  }
}

const MAX_DURATION_S = 30
/** Inline `sent`/`result` payloads are cut in the PDF — a table cell can't hold a whole JSON. */
const PDF_CELL_LIMIT = 500
const ddmmyyyy = (iso: string) => iso.split("-").reverse().join("/")

function targetLabel({ portals, processes, categories }: Searched) {
  const portal =
    portals.length === 0 ? "Todos os portais" : portals.length === 1 ? portals[0].title : `${portals.length} portais`
  const process =
    processes.length === 0
      ? ""
      : processes.length === 1
        ? ` · ${processes[0].name}`
        : ` · ${processes.length} processos`
  const category = !categories?.length
    ? ""
    : categories.length === 1
      ? ` · ${categories[0].title}`
      : ` · ${categories.length} categorias`
  return `${portal}${process}${category}`
}

function searchSummary(s: Searched) {
  return `${targetLabel(s)} · ${periodLabel(s)}`
}

function periodLabel(s: Searched) {
  if (!s.from || !s.to) return "mais recentes"
  return s.from === s.to ? ddmmyyyy(s.from) : `${ddmmyyyy(s.from)} a ${ddmmyyyy(s.to)}`
}

const today = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

const noopSubscribe = () => () => {}

function LogAnalysisPage() {
  // "Today" only exists in the browser's timezone — on the server (UTC) it can be another day.
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )
  const [cookie, setCookie] = useState("")
  const [portalIds, setPortalIds] = useState<string[]>([])
  const [type, setType] = useState<LogTypeFilter>("error")
  /** `idPortal:idPs` keys; empty = every process of the selected portals. */
  const [processKeys, setProcessKeys] = useState<string[]>([])
  const [minDuration, setMinDuration] = useState(0)
  /** Rubeus category ids the search is narrowed to; empty = every category. */
  const [searchCategoryIds, setSearchCategoryIds] = useState<string[]>([])
  /** Rubeus' category catalog, loaded once there is a portal session. */
  const [catalog, setCatalog] = useState<RubeusLogCategory[]>([])
  // "default" = today–today (resolved on the client); `undefined` = no period (most recent logs).
  const [rangeState, setRange] = useState<DateRange | undefined | "default">("default")
  const range = rangeState === "default" ? (hydrated ? { from: today(), to: today() } : undefined) : rangeState

  const [logs, setLogs] = useState<RubeusLogRow[]>([])
  const [categories, setCategories] = useState<RubeusLogCategory[]>([])
  const [searched, setSearched] = useState<Searched | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  // Credentials used by the last search — the detail dialog reuses them, even if the textarea changes.
  const [searchCredentials, setSearchCredentials] = useState<PsCredentials | null>(null)

  const [categoryFilter, setCategoryFilter] = useState<string[]>([])
  const [typeFilter, setTypeFilter] = useState("")
  const [selected, setSelected] = useState<RubeusLogRow | null>(null)

  // Logs stored for the client: the search saves the new ones; logs already stored are highlighted
  // and, when Rubeus returns them changed, synced only on the user's confirmation.
  const [source, setSource] = useState<"api" | "db">("api")
  const [storedStatus, setStoredStatus] = useState<Record<number, StoredLogStatus>>({})
  const [storedDetails, setStoredDetails] = useState<Map<number, RubeusLogDetail>>(() => new Map())
  const [syncTarget, setSyncTarget] = useState<RubeusLogRow[] | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [loadingDb, setLoadingDb] = useState(false)

  // Export: field picker dialog (fresh `key` per opening) + `log-show` cache of the current search.
  const [exportTarget, setExportTarget] = useState<LogExportTarget | null>(null)
  const [exportKey, setExportKey] = useState(0)
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null)
  const detailsCache = useRef(new Map<number, RubeusLogDetail>())
  const exportAbort = useRef<AbortController | null>(null)
  /** The running portal search — aborted by "Cancelar busca". */
  const searchAbort = useRef<AbortController | null>(null)
  /** Logs of a database search whose detail is saved. */
  const savedDetailIds = useRef(new Set<number>())

  useDestroyOnLeave(() => {
    searchAbort.current?.abort()
    exportAbort.current?.abort()
    setSearchCredentials(null)
  })

  /** Another client: nothing loaded with the previous session may be reused or saved under it. */
  function forgetClientData() {
    searchAbort.current?.abort()
    forgetPortals()
    closeExport()
    detailsCache.current = new Map()
    setPortalIds([])
    setProcessKeys([])
    setSearchCategoryIds([])
    setCatalog([])
    setSearchCredentials(null)
    setLogs([])
    setCategories([])
    setSearched(null)
    setSearchError(null)
    setCategoryFilter([])
    setTypeFilter("")
    setSelected(null)
    setSource("api")
    setStoredStatus({})
    setStoredDetails(new Map())
    setSyncTarget(null)
  }

  // Portals load by themselves once there is a session for the picked client (Acessar, a cookie kept
  // from this visit, or a pasted cookie). A single portal is picked; picked ones that are gone are cleared.
  const {
    portals,
    loading: loadingPortals,
    load: loadPortals,
    forget: forgetPortals,
    credentials,
    cookieReady,
  } = usePortals({
    cookie,
    loader: fetchLogPortals,
    onLoaded: (list) => {
      const active = new Set(list.map((p) => String(p.id)))
      const kept = list.length === 1 ? [String(list[0].id)] : portalIds.filter((id) => active.has(id))
      setPortalIds(kept)
      setProcessKeys((keys) => pruneByPortals(keys, kept))
    },
  })
  const processList = useMultiProcesses({
    credentials,
    cookieReady,
    idPortals: portalIds,
    loader: (ids) => fetchLogProcesses({ credentials, portalIds: ids }),
  })
  const loadingProcesses = processList.loading

  // The category catalog loads by itself once there is a session (one read per session).
  const catalogFor = useRef<string | null>(null)
  useEffect(() => {
    if (!cookieReady) return
    const key = JSON.stringify(credentials)
    if (catalogFor.current === key) return
    catalogFor.current = key
    void fetchLogCategories({ credentials }).then((res) => {
      if (res.success) setCatalog(res.categories)
      else catalogFor.current = null
    })
  }, [cookieReady, credentials])

  function reloadPortals() {
    processList.reload()
    void loadPortals()
  }

  /** The current selection, as it is kept with the results and in the history. */
  function selection(): Pick<Searched, "portals" | "processes"> {
    return {
      portals: portalIds.map((id) => ({ id: Number(id), title: portalTitleOf(portals, id) })),
      processes: parseProcessKeys(processKeys).map(({ idPortal, idPs }) => ({
        id: Number(idPs),
        name: processList.byPortal[idPortal]?.find((p) => p.id === idPs)?.name ?? `Processo ${idPs}`,
      })),
    }
  }

  // Cliente (obrigatório) + histórico: cada busca fica salva no cliente; `?history=<id>` reabre a
  // tabela (filtros, exportações). Detalhes/arquivos de um log reaberto pedem o cookie de novo.
  const history = useRubeusHistory<SavedSearch, { logs: RubeusLogRow[]; categories: RubeusLogCategory[] }>(
    "LOG_ANALYSIS",
    ({ params, result }) => {
      setLogs(result.logs)
      setCategories(result.categories)
      setSearched(fromSaved(params))
      detailsCache.current = new Map()
    }
  )

  /** Saves the searched logs the client doesn't have yet and marks which ones were already stored. */
  async function storeLogs(rows: RubeusLogRow[]) {
    const res = await storeSearchedLogs({ clientId: history.clientId, crmId: history.crmId, logs: rows })
    if (!res.success) return void toast.error(`Não foi possível salvar os logs no cliente: ${res.error}`)
    setStoredStatus(res.status)
    const values = Object.values(res.status)
    const created = values.filter((v) => v === "new").length
    const changed = values.filter((v) => v === "changed").length
    const existing = values.length - created
    toast.success(
      `${created} log(s) novo(s) salvo(s) no cliente` +
        (existing ? ` · ${existing} já existia(m) (destacados)` : "") +
        (changed ? ` · ${changed} com diferenças — use "Sincronizar"` : "")
    )
  }

  async function confirmSync() {
    if (!syncTarget) return
    setSyncing(true)
    const res = await syncStoredLogs({ clientId: history.clientId, crmId: history.crmId, logs: syncTarget })
    setSyncing(false)
    if (!res.success) return void toast.error(res.error)
    setStoredStatus((prev) => ({ ...prev, ...Object.fromEntries(syncTarget.map((r) => [r.id, "same" as const])) }))
    toast.success(`${res.count} log(s) sincronizado(s) no cliente`)
    setSyncTarget(null)
  }

  // Options of the "Categoria" search filter: the catalog, plus whatever the last results/database brought.
  const searchCategoryOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of catalog) map.set(String(c.id), c.title)
    for (const c of categories) if (!map.has(String(c.id))) map.set(String(c.id), c.title)
    for (const l of logs)
      if (l.categories_id && !map.has(l.categories_id))
        map.set(l.categories_id, l.categories_title ?? `Categoria ${l.categories_id}`)
    return [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
  }, [catalog, categories, logs])

  /** The categories the search is narrowed to, with their titles, as they are kept with the results. */
  function pickedCategories(): Searched["categories"] {
    if (!searchCategoryIds.length) return undefined
    return searchCategoryIds.map((id) => ({
      id,
      title: searchCategoryOptions.find((c) => c.value === id)?.label ?? `Categoria ${id}`,
    }))
  }

  /** "Buscar do banco": the client's stored logs with the current filters — no cookie needed. */
  async function searchStored() {
    if (!history.requireClient()) return
    const picked = selection()
    const from = range?.from ? format(range.from, "yyyy-MM-dd") : undefined
    const to = range?.from ? format(range.to ?? range.from, "yyyy-MM-dd") : undefined
    setLoadingDb(true)
    setSearchError(null)
    try {
      const res = await listStoredLogs({
        clientId: history.clientId,
        crmId: history.crmId,
        filter: {
          portalIds: picked.portals.length ? picked.portals.map((p) => p.id) : undefined,
          selectiveProcessIds: picked.processes.length ? picked.processes.map((p) => p.id) : undefined,
          from,
          to,
          type: type === "all" ? undefined : type,
          minDurationMs: minDuration > 0 ? minDuration * 1000 : undefined,
          categoriesIds: searchCategoryIds.length ? searchCategoryIds : undefined,
        },
      })
      if (!res.success) return void toast.error(res.error)
      const rows = res.logs.map((l) => l.row)
      setLogs(rows)
      setCategories(res.categories.map((c) => ({ id: Number(c.id), title: c.title })))
      setSearched({ ...picked, from, to, type, minDuration, categories: pickedCategories() })
      setSource("db")
      setStoredStatus({})
      // Saved content is encrypted: loaded when a log is opened or exported.
      savedDetailIds.current = new Set(res.logs.flatMap((l) => (l.hasDetail ? [l.row.id] : [])))
      setStoredDetails(new Map())
      detailsCache.current = new Map()
      setCategoryFilter([])
      setTypeFilter("")
      toast[rows.length ? "success" : "info"](
        rows.length ? `${rows.length} log(s) salvo(s) no cliente` : "Nenhum log salvo no cliente para estes filtros"
      )
    } finally {
      setLoadingDb(false)
    }
  }

  const missing = missingFieldsMessage([["Portal", portalIds.length > 0]])

  async function search() {
    if (!cookieReady) return void toast.error(NO_PORTAL_SESSION_MESSAGE)
    if (missing) return void toast.error(missing)
    if (!history.requireClient()) return
    const from = range?.from ? format(range.from, "yyyy-MM-dd") : undefined
    const to = range?.from ? format(range.to ?? range.from, "yyyy-MM-dd") : undefined
    const params: Searched = { ...selection(), from, to, type, minDuration, categories: pickedCategories() }

    const controller = new AbortController()
    searchAbort.current = controller
    setSearching(true)
    setSearchError(null)
    try {
      const res = await requestLogSearch(
        {
          credentials,
          type,
          from,
          to,
          portalIds: portalIds.map(Number),
          processos: processKeys,
          minDurationMs: minDuration > 0 ? minDuration * 1000 : undefined,
          categoriesIds: searchCategoryIds,
        },
        controller.signal
      )
      if (!res.success) {
        setSearchError(res.error)
        toast.error(res.error)
        return
      }
      setLogs(res.logs)
      setCategories(res.categories)
      setSearched(params)
      setSearchCredentials(credentials)
      detailsCache.current = new Map()
      setCategoryFilter([])
      setTypeFilter("")
      setSource("api")
      setStoredStatus({})
      setStoredDetails(new Map())
      if (res.logs.length > 0) void storeLogs(res.logs)
      if (res.warning) toast.warning(res.warning)
      if (res.logs.length === 0) toast.info("Nenhum log encontrado para os filtros informados")
      else
        void history.save(
          `${searchSummary(params)} (${res.logs.length} log${res.logs.length === 1 ? "" : "s"})`,
          params,
          {
            logs: res.logs,
            categories: res.categories,
          }
        )
    } catch (e) {
      if (controller.signal.aborted) return void toast.info("Busca cancelada")
      setSearchError((e as Error).message)
      toast.error((e as Error).message)
    } finally {
      setSearching(false)
    }
  }

  const filteredLogs = useMemo(
    () =>
      logs.filter(
        (l) =>
          (!categoryFilter.length || (!!l.categories_id && categoryFilter.includes(l.categories_id))) &&
          (!typeFilter || (typeFilter === "error" ? isErrorLog(l.log_type_id) : !isErrorLog(l.log_type_id)))
      ),
    [logs, categoryFilter, typeFilter]
  )

  // Categories present in the result first (with the API catalog as names/fallback).
  const categoryOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const l of logs)
      if (l.categories_id) map.set(l.categories_id, l.categories_title ?? `Categoria ${l.categories_id}`)
    for (const c of categories) if (!map.has(String(c.id)) && logs.length === 0) map.set(String(c.id), c.title)
    return [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
  }, [logs, categories])

  const portalFallback = searched?.portals.length === 1 ? searched.portals[0].title : ""
  const errorCount = useMemo(() => filteredLogs.filter((l) => isErrorLog(l.log_type_id)).length, [filteredLogs])

  function fileName(s: Searched) {
    const [portal] = s.portals
    const portals =
      s.portals.length === 0
        ? "todos-os-portais"
        : s.portals.length === 1
          ? slugify(portal.title) || portal.id
          : `${s.portals.length}-portais`
    const processes =
      s.processes.length === 0
        ? ""
        : s.processes.length === 1
          ? `ps${s.processes[0].id}-`
          : `${s.processes.length}-processos-`
    return `logs-${portals}-${processes}${s.from && s.to ? `${s.from}_${s.to}` : "recentes"}`
  }
  const baseFileName = searched ? fileName(searched) : "logs"

  function openExport(target: LogExportTarget) {
    setExportKey((k) => k + 1)
    setExportProgress(null)
    setExportTarget(target)
  }

  function closeExport() {
    exportAbort.current?.abort()
    exportAbort.current = null
    setExportProgress(null)
    setExportTarget(null)
  }

  /** Saved details of a database search, in batches (one action at a time). */
  async function loadSavedDetails(rows: RubeusLogRow[]): Promise<boolean> {
    const ids = rows.filter((r) => savedDetailIds.current.has(r.id) && !detailsCache.current.has(r.id)).map((r) => r.id)
    for (let i = 0; i < ids.length; i += 200) {
      const res = await getStoredLogDetails({ clientId: history.clientId, crmId: history.crmId, ids: ids.slice(i, i + 200) })
      if (!res.success) {
        toast.error(res.error)
        return false
      }
      for (const detail of res.details) detailsCache.current.set(detail.id, detail)
    }
    return true
  }

  async function loadStoredDetail(row: RubeusLogRow) {
    const res = await getStoredLogDetails({ clientId: history.clientId, crmId: history.crmId, ids: [row.id] })
    if (!res.success) throw new Error(res.error)
    return res.details[0] ?? null
  }

  /** Loads the `log-show` of the logs not cached yet; `false` when cancelled or failed (already reported). */
  async function loadMissingDetails(rows: RubeusLogRow[]): Promise<boolean> {
    if (source === "db") return loadSavedDetails(rows)
    const missing = rows.filter((r) => r.categories_id && !detailsCache.current.has(r.id))
    if (missing.length === 0) return true
    if (!searchCredentials) {
      toast.error("Refaça a busca para exportar os detalhes dos logs")
      return false
    }
    const controller = new AbortController()
    exportAbort.current = controller
    let done = 0
    let failed = 0
    let fatal: string | null = null
    setExportProgress({ done, total: missing.length })
    try {
      await streamLogDetails(
        { credentials: searchCredentials, items: missing.map((r) => ({ id: r.id, categoriesId: r.categories_id! })) },
        (event) => {
          if (event.type === "detail") detailsCache.current.set(event.log.id, event.log)
          else if (event.type === "failed") failed++
          else if (event.type === "error") fatal = event.error
          if (event.type === "detail" || event.type === "failed")
            setExportProgress({ done: ++done, total: missing.length })
        },
        controller.signal
      )
    } catch (e) {
      if (controller.signal.aborted) return false
      fatal = (e as Error).message
    } finally {
      if (exportAbort.current === controller) exportAbort.current = null
    }
    if (controller.signal.aborted) return false
    if (fatal) {
      toast.error(fatal)
      setExportProgress(null)
      return false
    }
    if (failed > 0)
      toast.warning(`Não foi possível carregar os detalhes de ${failed} log(s) — esses campos saem como "-"`)
    return true
  }

  async function confirmExport(keys: LogExportFieldKey[]) {
    const target = exportTarget
    if (!target) return
    const rows = filteredLogs
    if (needsLogDetails(keys) && !(await loadMissingDetails(rows))) return
    const data = buildLogExport(rows, detailsCache.current, keys, portalFallback)
    try {
      if (target === "sheets") {
        const values = data.rows.map((r) => r.map(exportValueText))
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([sheetHtml(data.headers, values)], { type: "text/html" }),
            "text/plain": new Blob([toTsv(data.headers, values)], { type: "text/plain" }),
          }),
        ])
        toast.success(`${rows.length} log(s) copiados — cole no Google Sheets (Ctrl+V)`)
      } else if (target === "xlsx") {
        await exportRowsAsXlsx(data, `${baseFileName}.xlsx`, { sheetName: "Logs", autoWidth: true, autoFilter: true })
      } else if (target === "csv") {
        exportRowsAsCsv(data, `${baseFileName}.csv`)
      } else {
        const cut = (v: LogExportValue) =>
          typeof v === "string" && v.length > PDF_CELL_LIMIT ? `${v.slice(0, PDF_CELL_LIMIT)}…` : v
        await exportRowsAsPdf(
          { headers: data.headers, rows: data.rows.map((r) => r.map(cut)) },
          `${baseFileName}.pdf`,
          "Análise de logs",
          searched ? searchSummary(searched) : undefined
        )
      }
      setExportProgress(null)
      setExportTarget(null)
    } catch (e) {
      setExportProgress(null)
      toast.error(
        target === "sheets"
          ? "Não foi possível copiar para a área de transferência"
          : `Falha ao exportar: ${(e as Error).message}`
      )
    }
  }

  const changedLogs = useMemo(() => logs.filter((l) => storedStatus[l.id] === "changed"), [logs, storedStatus])
  const columns = useMemo(() => {
    if (source !== "api" || Object.keys(storedStatus).length === 0) return buildLogColumns(portalFallback)
    const label: Record<StoredLogStatus, string> = { new: "Novo", same: "Já salvo", changed: "Diferente" }
    return buildLogColumns(portalFallback, [
      {
        id: "cadastro",
        header: "Cadastro",
        accessorFn: (r: RubeusLogRow) => (storedStatus[r.id] ? label[storedStatus[r.id]] : "-"),
        meta: { width: 220, exportValue: (r: RubeusLogRow) => (storedStatus[r.id] ? label[storedStatus[r.id]] : "-") },
        cell: ({ row }) => {
          const st = storedStatus[row.original.id]
          if (!st) return "-"
          return (
            <span className="flex items-center gap-1.5">
              <Chip
                size="small"
                variant={st === "new" ? "outlined" : "filled"}
                color={st === "new" ? "success" : st === "same" ? "info" : "warning"}
                label={label[st]}
              />
              {st === "changed" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation()
                    setSyncTarget([row.original])
                  }}
                >
                  <RefreshCw className="size-3.5" /> Sincronizar
                </Button>
              )}
            </span>
          )
        },
      },
    ])
  }, [portalFallback, source, storedStatus])

  const filterPanel = (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field>
        <FieldLabel>Categoria</FieldLabel>
        <MultiSelect
          items={categoryOptions}
          value={categoryFilter}
          onValueChange={setCategoryFilter}
          placeholder="Todas"
        />
      </Field>
      <Field>
        <FieldLabel>Tipo</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "error", label: "Erro" },
            { value: "info", label: "Info" },
          ]}
          value={typeFilter || "all"}
          onValueChange={(v) => setTypeFilter(!v || v === "all" ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="error">Erro</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </div>
  )

  const noRows = filteredLogs.length === 0

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <ScrollText className="h-5 w-5" /> Análise de logs
        </h1>
        <p className="text-sm text-muted-foreground">
          Busque os logs de integração de um ou mais portais Rubeus por processo seletivo (opcional), tipo, período e
          duração, abra cada log para ver os dados enviados e retornados, e exporte a lista (CSV, Excel, PDF ou Google
          Sheets) pelo menu Processos, escolhendo os campos.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <RubeusConnection
            autoAccess
            history={history}
            cookie={cookie}
            onCookieChange={setCookie}
            onClientSwitch={forgetClientData}
            disabled={searching || loadingDb || loadingPortals || loadingProcesses || syncing}
          />
          <LoadPortalsButton
            onClick={reloadPortals}
            loading={loadingPortals}
            disabled={!cookieReady}
            count={portals?.length}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(15rem,1.2fr)]">
            <PortalProcessMultiFields
              portals={portals}
              loadingPortals={loadingPortals}
              processes={processList}
              idPortals={portalIds}
              processos={processKeys}
              onPortalsChange={setPortalIds}
              onProcessosChange={setProcessKeys}
              disabled={searching || loadingDb}
            />
            <Field>
              <FieldLabel>Tipo</FieldLabel>
              <Select items={TYPE_OPTIONS} value={type} onValueChange={(v) => v && setType(v as LogTypeFilter)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Categoria</FieldLabel>
              <MultiSelect
                items={searchCategoryOptions}
                value={searchCategoryIds}
                onValueChange={setSearchCategoryIds}
                placeholder="Todas"
                disabled={searching || loadingDb}
              />
            </Field>
            <Field>
              <FieldLabel>Período</FieldLabel>
              <DateRangePicker value={range} onValueChange={setRange} placeholder="Mais recentes" className="w-full" />
            </Field>
          </div>

          <MissingFieldsHint
            message={missingFieldsMessage([
              ["sessão Rubeus (ou use Buscar do banco)", cookieReady],
              ["Portal", portalIds.length > 0],
            ])}
          />

          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="w-full max-w-sm">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Duração mínima</span>
                <span className="font-medium">{minDuration > 0 ? `≥ ${minDuration}s` : "Qualquer"}</span>
              </div>
              <Slider
                min={0}
                max={MAX_DURATION_S}
                step={1}
                value={minDuration}
                onValueChange={(v: number) => setMinDuration(v)}
                valueLabelFormat={(v) => `${v}s`}
                aria-label="Duração mínima em segundos"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={search} disabled={searching || loadingDb || !cookieReady || !!missing}>
                {searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Buscar logs
              </Button>
              {searching && (
                <Button variant="outline" onClick={() => searchAbort.current?.abort()}>
                  <X className="size-4" /> Cancelar busca
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => void searchStored()}
                disabled={searching || loadingDb}
                title="Busca os logs já salvos no cliente (sem consultar o Rubeus)"
              >
                {loadingDb ? <Loader2 className="size-4 animate-spin" /> : <Database className="size-4" />} Buscar do
                banco
              </Button>
            </div>
          </div>

          {searchError && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{searchError}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {(searched || searching) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              Logs
              {searched && (
                <span className="text-sm font-normal text-muted-foreground">
                  {targetLabel(searched)} · {periodLabel(searched)}
                  {searched.minDuration > 0 ? ` · ≥ ${searched.minDuration}s` : ""} · {filteredLogs.length} log(s)
                  {errorCount > 0 ? `, ${errorCount} erro(s)` : ""}
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredLogs}
              loading={searching && logs.length === 0}
              refreshing={searching && logs.length > 0}
              searchPlaceholder="Filtrar logs..."
              pageSize={25}
              filterPanel={filterPanel}
              onRowClick={setSelected}
              isRowHighlighted={(r) =>
                source === "api" && (storedStatus[r.id] === "same" || storedStatus[r.id] === "changed")
              }
              toolbarActions={
                source === "api" && changedLogs.length > 1 ? (
                  <Button variant="outline" onClick={() => setSyncTarget(changedLogs)}>
                    <RefreshCw className="size-4" /> Sincronizar todos ({changedLogs.length})
                  </Button>
                ) : undefined
              }
              onExport={(format) => {
                if (searching || noRows) return void toast.info("Nenhum log para exportar")
                openExport(format)
              }}
              processExportActions={
                <DropdownMenuItem
                  onClick={() => {
                    if (searching || noRows) return void toast.info("Nenhum log para exportar")
                    openExport("sheets")
                  }}
                >
                  <ClipboardCopy /> Copiar p/ Google Sheets
                </DropdownMenuItem>
              }
              emptyMessage={searching ? "Buscando logs..." : "Nenhum log encontrado."}
            />
          </CardContent>
        </Card>
      )}

      <LogExportDialog
        key={exportKey}
        target={exportTarget}
        rowCount={filteredLogs.length}
        progress={exportProgress}
        onConfirm={(keys) => void confirmExport(keys)}
        onCancel={closeExport}
      />
      <LogDetailDialog
        row={selected}
        credentials={source === "api" ? searchCredentials : null}
        loadDetail={source === "db" ? loadStoredDetail : undefined}
        storedDetail={selected ? (storedDetails.get(selected.id) ?? null) : null}
        onDetailLoaded={(detail) => {
          detailsCache.current.set(detail.id, detail)
          setStoredDetails((prev) => new Map(prev).set(detail.id, detail))
          if (history.clientId && storedStatus[detail.id])
            void saveStoredLogDetail({ clientId: history.clientId, crmId: history.crmId, detail })
        }}
        onOpenChange={(open) => !open && setSelected(null)}
      />
      <ConfirmDialog
        open={!!syncTarget}
        onOpenChange={(open) => !open && setSyncTarget(null)}
        title={
          syncTarget && syncTarget.length > 1
            ? `Sincronizar ${syncTarget.length} logs?`
            : `Sincronizar o log ${syncTarget?.[0]?.id ?? ""}?`
        }
        description="O registro salvo no cliente será substituído pelo que o Rubeus retornou agora nesta busca."
        confirmLabel="Sincronizar"
        loading={syncing}
        onConfirm={() => void confirmSync()}
      />
    </div>
  )
}

export default function Page() {
  return (
    <ResetOnNavigation>
      <LogAnalysisPage />
    </ResetOnNavigation>
  )
}
