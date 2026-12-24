"use client"

import { useUrlParams } from "@/hooks/use-url-params"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { format } from "date-fns"
import type { DateRange } from "@/components/ui/date-range-picker"
import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { ClientSelect } from "@/components/shared/client-select"
import { Combobox } from "@/components/ui/combobox"
import { MultiSelect } from "@/components/ui/multi-select"
import { Slider } from "@/components/ui/slider"
import { DateRangePicker } from "@/components/ui/date-range-picker"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CodeEditor, type CodeEditorLanguage } from "@/components/shared/code-editor"
import { Button } from "@/components/ui/button"
import { formatDate, formatDuration } from "@/utils/format"
import { safeFormatXmlDeep, extractEntityName } from "@/utils/xml"
import { ENTITY_LABELS, formatBlockingReferences, type BlockingReference } from "@/lib/entity-labels"
import { reexecuteSoapLog } from "@/actions/soap"
import { getActivitySoapResponse } from "@/actions/admin/activity-log"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/utils/cn"
import { FileText, Radio, Mail, Plug, Trash2, Maximize2, Minimize2, Eye, RotateCcw, Download, Copy } from "lucide-react"
import { toast } from "@/lib/toast"
import { STATUS_SYMBOLS } from "@/lib/activity-status"
import type { ActivityRow, ActivitySource, ActivityStatus } from "@/services/activity-log.service"
import type { AuditLog, SoapLog, EmailLog, ApiLog, Client, Dataserver, Process } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"
import type { TbcRow } from "@/services/tbc.service"
import type { SoapEndpointTypeWithMethods } from "@/services/soap-endpoint.service"
import { WS_NAME_LABELS, type WsName } from "@/lib/ws-names"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Field, FieldLabel } from "@/components/ui/field"
import { TruncatedText } from "@/components/shared/truncated-text"

interface TipoOption {
  value: string
  label: string
}

interface ActivityLogTableProps {
  data: ActivityRow[]
  meta: PaginationMeta
  clients: Client[]
  tbcs: TbcRow[]
  endpointTypes: SoapEndpointTypeWithMethods[]
  tipoOptions: { crud: TipoOption[]; deletion: TipoOption[]; api: TipoOption[] }
  methodOptions: TipoOption[]
  /** From the same `Dataserver`/`Process` catalogs the SOAP Builder page (`/totvs/soap/builder`) lets the
   *  user pick from — not distinct values scraped out of SoapLog. */
  dataservers: Dataserver[]
  processes: Process[]
  statusCodes: number[]
  canReexecuteSoap: boolean
}

const HTTP_STATUS_LABELS: Record<number, string> = {
  0: "Erro",
  200: "OK",
  201: "Criado",
  204: "Sem conteúdo",
  400: "Requisição inválida",
  401: "Não autorizado",
  403: "Proibido",
  404: "Não encontrado",
  408: "Tempo esgotado",
  409: "Conflito",
  422: "Entidade não processável",
  429: "Muitas requisições",
  500: "Erro interno",
  502: "Gateway inválido",
  503: "Serviço indisponível",
  504: "Tempo do gateway esgotado",
}

function formatStatusOption(status: number): string {
  const label = HTTP_STATUS_LABELS[status]
  return label ? `${status} - ${label}` : String(status)
}

const STATUS_SYMBOL_OPTIONS: { value: string; label: string; variant: "default" | "destructive" | "secondary" }[] = [
  { value: STATUS_SYMBOLS.CRUD_OK, label: "CRUD — OK", variant: "default" },
  { value: STATUS_SYMBOLS.EMAIL_SENT, label: "E-mail — Enviado", variant: "default" },
  { value: STATUS_SYMBOLS.EMAIL_FAILED, label: "E-mail — Falhou", variant: "destructive" },
  { value: STATUS_SYMBOLS.EMAIL_SKIPPED, label: "E-mail — Ignorado", variant: "secondary" },
  { value: STATUS_SYMBOLS.DELETION_BLOCKED, label: "Exclusão — Bloqueada", variant: "secondary" },
]

const SOURCE_LABELS: Record<ActivitySource, string> = {
  CRUD: "CRUD",
  SOAP: "SOAP",
  EMAIL: "E-mail",
  API: "API",
  DELETION: "Exclusão Bloqueada",
}
const SOURCE_ICONS: Record<ActivitySource, typeof FileText> = {
  CRUD: FileText,
  SOAP: Radio,
  EMAIL: Mail,
  API: Plug,
  DELETION: Trash2,
}

const SORTABLE_COLUMNS = ["createdAt"]

function statusVariant(status: ActivityStatus): "default" | "destructive" | "secondary" {
  if (status === "ERROR") return "destructive"
  if (status === "SKIPPED") return "secondary"
  return "default"
}

function statusLabel(status: ActivityStatus): string {
  if (status === "ERROR") return "Erro"
  if (status === "SKIPPED") return "Ignorado"
  return "OK"
}

export function ActivityLogTable({
  data,
  meta,
  clients,
  tbcs,
  endpointTypes,
  tipoOptions,
  methodOptions,
  dataservers,
  processes,
  statusCodes,
  canReexecuteSoap,
}: ActivityLogTableProps) {
  const { searchParams, isPending, pushParams, refresh } = useUrlParams()
  const [detail, setDetail] = useState<ActivityRow | null>(null)
  const [executing, setExecuting] = useState<string | null>(null)
  const [reexecuteRow, setReexecuteRow] = useState<ActivityRow | null>(null)

  const sortParam = searchParams.get("sort")
  const sort = sortParam
    ? { field: "createdAt", direction: sortParam.split(":")[1] as "asc" | "desc" }
    : { field: "createdAt", direction: "desc" as const }

  const [sourceFilter, setSourceFilter] = useState(searchParams.get("source") || "")
  const [clientFilter, setClientFilter] = useState(searchParams.get("clientId") || "")
  const [tbcFilter, setTbcFilter] = useState(searchParams.get("tbcId") || "")
  const [tipoFilter, setTipoFilter] = useState(searchParams.get("tipo") || "")
  const [methodFilter, setMethodFilter] = useState(searchParams.get("method") || "")
  const [dataserverProcessFilter, setDataserverProcessFilter] = useState(searchParams.get("dataserverProcess") || "")
  const [statusFilter, setStatusFilter] = useState<string[]>(
    searchParams.get("status")?.split(",").filter(Boolean) || []
  )
  const [minDuration, setMinDuration] = useState(Number(searchParams.get("minDuration")) || 0)
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const from = searchParams.get("dateFrom")
    const to = searchParams.get("dateTo")
    return from ? { from: new Date(from), to: to ? new Date(to) : undefined } : undefined
  })

  const filteredTbcs = clientFilter ? tbcs.filter((t) => t.client?.id === clientFilter) : []
  const tipoItems = [
    ...tipoOptions.crud,
    ...tipoOptions.deletion,
    ...tipoOptions.api,
    ...endpointTypes.map((t) => ({ value: `soap:${t.id}`, label: `SOAP — ${t.label}` })),
  ]

  const selectedEndpointType = tipoFilter.startsWith("soap:")
    ? endpointTypes.find((t) => `soap:${t.id}` === tipoFilter)
    : undefined
  const methodItems = selectedEndpointType
    ? selectedEndpointType.methods.map((m) => ({ value: m.method, label: m.label }))
    : methodOptions

  // Mirrors /soap/builder: only endpoint types of kind "dataserver"/"process" have a catalog to pick
  // from (Consulta SQL/Fórmula Visual/Relatórios have none), so narrow — or hide — accordingly.
  const dataserverItems = dataservers.map((d) => ({ value: `dataserver:${d.id}`, label: `${d.name} (${d.code})` }))
  const processItems = processes.map((p) => ({ value: `process:${p.id}`, label: `${p.name} (${p.code})` }))
  const dataserverProcessItems = !tipoFilter
    ? [...dataserverItems, ...processItems]
    : selectedEndpointType?.type === "dataserver"
      ? dataserverItems
      : selectedEndpointType?.type === "process"
        ? processItems
        : []
  const dataserverProcessDisabled = !!tipoFilter && dataserverProcessItems.length === 0
  const dataserverProcessPlaceholder = dataserverProcessDisabled ? "Não se aplica a este tipo" : "Todos"

  const statusItems = [
    ...statusCodes.map((s) => ({
      value: String(s),
      label: formatStatusOption(s),
      render: (
        <span className="flex items-center gap-2">
          <span className="font-mono text-xs">{s}</span>
          <Badge variant={s < 400 ? "default" : "destructive"}>{HTTP_STATUS_LABELS[s] || String(s)}</Badge>
        </span>
      ),
    })),
    ...STATUS_SYMBOL_OPTIONS.map((s) => ({
      value: s.value,
      label: s.label,
      render: (
        <span className="flex items-center gap-2">
          <Badge variant={s.variant}>{s.label}</Badge>
        </span>
      ),
    })),
  ]

  function clearFilters() {
    setSourceFilter("")
    setClientFilter("")
    setTbcFilter("")
    setTipoFilter("")
    setMethodFilter("")
    setDataserverProcessFilter("")
    setStatusFilter([])
    setMinDuration(0)
    setDateRange(undefined)
    pushParams({
      source: undefined,
      clientId: undefined,
      tbcId: undefined,
      tipo: undefined,
      method: undefined,
      dataserverProcess: undefined,
      status: undefined,
      minDuration: undefined,
      dateFrom: undefined,
      dateTo: undefined,
      page: 1,
    })
  }

  function applyFilters() {
    pushParams({
      source: sourceFilter || undefined,
      clientId: clientFilter || undefined,
      tbcId: tbcFilter || undefined,
      tipo: tipoFilter || undefined,
      method: methodFilter || undefined,
      dataserverProcess: dataserverProcessFilter || undefined,
      status: statusFilter.length ? statusFilter.join(",") : undefined,
      minDuration: minDuration || undefined,
      dateFrom: dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : undefined,
      dateTo: dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : undefined,
      page: 1,
    })
  }

  async function confirmReexecute() {
    const row = reexecuteRow
    if (!row || row.source !== "SOAP") return
    setExecuting(row.id)
    try {
      const result = await reexecuteSoapLog(row.id)
      if (result.success) {
        toast.success("Reexecução concluída")
        refresh()
      } else {
        toast.error(result.error || "Erro na reexecução")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro na reexecução")
    } finally {
      setExecuting(null)
      setReexecuteRow(null)
    }
  }

  const filterPanel = (
    <DataTableFilterPanel onApply={applyFilters} onClear={clearFilters}>
      <Field>
        <FieldLabel>Cliente</FieldLabel>
        <ClientSelect
          searchable
          clients={clients}
          value={clientFilter}
          emptyLabel="Todos"
          onValueChange={(v) => {
            setClientFilter(v)
            setTbcFilter("")
          }}
        />
      </Field>
      <Field>
        <FieldLabel>TBC</FieldLabel>
        <Combobox
          items={filteredTbcs.map((t) => ({ value: t.id, label: t.name }))}
          value={tbcFilter}
          onValueChange={setTbcFilter}
          placeholder={clientFilter ? "Todos" : "Selecione um cliente primeiro"}
          disabled={!clientFilter}
        />
      </Field>
      <Field>
        <FieldLabel>Fonte</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todas" },
            ...Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label })),
          ]}
          value={sourceFilter || "all"}
          onValueChange={(v) => setSourceFilter(!v || v === "all" ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todas" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            {Object.entries(SOURCE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Tipo</FieldLabel>
        <Select
          items={[{ value: "all", label: "Todos" }, ...tipoItems]}
          value={tipoFilter || "all"}
          onValueChange={(v) => {
            const next = !v || v === "all" ? "" : v
            setTipoFilter(next)
            // A dataserver/processo or método valid for the previous Tipo/Serviço may not exist
            // (or may not even apply) under the new one.
            setDataserverProcessFilter("")
            setMethodFilter("")
          }}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {tipoItems.map((t) => (
              <SelectItem key={t.value} value={t.value}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Dataserver / Processo</FieldLabel>
        <Combobox
          items={dataserverProcessItems}
          value={dataserverProcessFilter}
          onValueChange={setDataserverProcessFilter}
          placeholder={dataserverProcessPlaceholder}
          disabled={dataserverProcessDisabled}
        />
      </Field>
      <Field>
        <FieldLabel>Método</FieldLabel>
        <Select
          items={[{ value: "all", label: "Todos" }, ...methodItems]}
          value={methodFilter || "all"}
          onValueChange={(v) => setMethodFilter(!v || v === "all" ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {methodItems.map((m) => (
              <SelectItem key={m.value} value={m.value}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Status</FieldLabel>
        <MultiSelect items={statusItems} value={statusFilter} onValueChange={setStatusFilter} placeholder="Todos" />
      </Field>
      <div className="space-y-2">
        <Label>Duração mínima: {minDuration}s</Label>
        <Slider min={0} max={60} step={1} value={minDuration} onValueChange={setMinDuration} className="pt-2" />
      </div>
      <div className="space-y-2">
        <Label>Período</Label>
        <DateRangePicker value={dateRange} onValueChange={setDateRange} placeholder="Selecione um período" />
      </div>
    </DataTableFilterPanel>
  )

  const columns: ColumnDef<ActivityRow>[] = useMemo(
    () => [
      {
        id: "source",
        header: "Fonte",
        meta: { width: 120 },
        cell: ({ row }) => {
          const Icon = SOURCE_ICONS[row.original.source]
          return (
            <Badge variant="outline" className="gap-1">
              <Icon className="h-3 w-3" />
              {SOURCE_LABELS[row.original.source]}
            </Badge>
          )
        },
      },
      {
        accessorKey: "summary",
        header: "Resumo",
        meta: { flex: 3, minWidth: 260 },
        cell: ({ row }) => <TruncatedText text={row.original.summary} className="max-w-[480px]" />,
      },
      {
        accessorKey: "actorName",
        header: "Usuário",
        meta: { flex: 1, minWidth: 180 },
        cell: ({ row }) => row.original.actorName || "Sistema",
      },
      {
        id: "status",
        header: "Status",
        meta: { width: 110 },
        cell: ({ row }) => (
          <Badge variant={statusVariant(row.original.status)}>{statusLabel(row.original.status)}</Badge>
        ),
      },
      {
        accessorKey: "durationMs",
        header: "Duração",
        meta: { width: 110, align: "right" },
        cell: ({ row }) => (row.original.durationMs ? formatDuration(row.original.durationMs) : "-"),
      },
      {
        accessorKey: "createdAt",
        header: "Data",
        meta: { width: 200 },
        cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.createdAt)}</span>,
      },
      {
        id: "actions",
        meta: { width: 96 },
        cell: ({ row }) => {
          if (row.original.source !== "SOAP" || !canReexecuteSoap) return null
          return (
            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              <WithTooltip label="Ver detalhes">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setDetail(row.original)}
                  aria-label="Ver detalhes"
                >
                  <Eye className="h-4 w-4" />
                </Button>
              </WithTooltip>
              <WithTooltip label="Reexecutar" disabledSafe>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={executing === row.original.id}
                  onClick={() => setReexecuteRow(row.original)}
                  aria-label="Reexecutar"
                >
                  <RotateCcw className={cn("h-4 w-4", executing === row.original.id && "animate-spin")} />
                </Button>
              </WithTooltip>
            </div>
          )
        },
      },
    ],
    [canReexecuteSoap, executing]
  )

  return (
    <>
      <DataTable
        refreshing={isPending}
        columns={columns}
        data={data}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        onRowClick={(row) => setDetail(row)}
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={(s) => pushParams({ sort: `${s.field}:${s.direction}`, page: 1 })}
        sortableColumns={SORTABLE_COLUMNS}
      />

      {reexecuteRow && (
        <ConfirmDialog
          open={!!reexecuteRow}
          onOpenChange={(open) => !executing && !open && setReexecuteRow(null)}
          title="Reexecutar chamada SOAP"
          description={`Isso vai reexecutar "${reexecuteRow.summary}", chamando antes AutenticaAcesso e CheckServiceActivity (exigido pelo TOTVS). Se o método grava ou exclui, o RM do cliente será alterado de novo.`}
          confirmLabel="Reexecutar"
          onConfirm={confirmReexecute}
          loading={!!executing}
          loadingLabel="Reexecutando..."
        />
      )}

      <ActivityDetailDialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)} row={detail} />
    </>
  )
}

function ActivityDetailDialog({
  open,
  onOpenChange,
  row: current,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  row: ActivityRow | null
}) {
  const [expanded, setExpanded] = useState(false)
  // Keeps the last record while the dialog animates out (the parent clears it on close).
  const [row, setRow] = useState(current)
  if (current && current !== row) setRow(current)

  if (!row) return null

  const Icon = SOURCE_ICONS[row.source]

  async function handleCopyId() {
    if (!row) return
    await navigator.clipboard.writeText(row.id)
    toast.success("ID copiado")
  }

  return (
    <Dialog
      open={open}
      dirty={false}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setExpanded(false)
      }}
    >
      <DialogContent
        size={expanded ? "fullscreen" : "lg"}
        headerActions={
          <WithTooltip label={expanded ? "Tamanho normal" : "Expandir"}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? "Tamanho normal" : "Expandir"}
            >
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
          </WithTooltip>
        }
      >
        <DialogHeader>
          <DialogTitle className="flex items-start gap-2 leading-snug" title={row.summary}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="line-clamp-2 break-words">{row.summary}</span>
          </DialogTitle>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <Badge variant="outline">{SOURCE_LABELS[row.source]}</Badge>
            <Badge variant={statusVariant(row.status)}>{statusLabel(row.status)}</Badge>
          </div>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <DetailSection title="Informações gerais">
            <DetailGrid wide>
              <DetailField label="Usuário">{row.actorName || "Sistema"}</DetailField>
              <DetailField label="Data">{formatDate(row.createdAt)}</DetailField>
              <DetailField label="Duração">{row.durationMs ? formatDuration(row.durationMs) : "-"}</DetailField>
              <DetailField label="ID do registro">
                <span className="flex items-center gap-1">
                  <span className="min-w-0 font-mono text-xs break-all">{row.id}</span>
                  <WithTooltip label="Copiar ID">
                    <Button type="button" variant="ghost" size="icon-xs" onClick={handleCopyId} aria-label="Copiar ID">
                      <Copy />
                    </Button>
                  </WithTooltip>
                </span>
              </DetailField>
            </DetailGrid>
          </DetailSection>

          {row.source === "CRUD" && <CrudDetail raw={row.raw as AuditLog} />}
          {row.source === "SOAP" && <SoapDetail raw={row.raw as Omit<SoapLog, "xmlResponse" | "jsonResponse">} />}
          {row.source === "EMAIL" && <EmailDetail raw={row.raw as EmailLog} />}
          {row.source === "API" && <ApiDetail raw={row.raw as ApiLog} />}
          {row.source === "DELETION" && <DeletionDetail raw={row.raw as AuditLog} />}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl bg-muted p-4">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

function DetailGrid({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return <dl className={cn("grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2", wide && "lg:grid-cols-4")}>{children}</dl>
}

function DetailField({
  label,
  full,
  mono,
  children,
}: {
  label: string
  full?: boolean
  mono?: boolean
  children: ReactNode
}) {
  return (
    <div className={cn("min-w-0", full && "col-span-full")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 text-sm break-words", mono && "font-mono text-xs break-all")}>{children}</dd>
    </div>
  )
}

function DetailError({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <div className="rounded-lg bg-destructive/8 p-3 text-destructive">
      <p className="mb-1 text-xs font-semibold uppercase">Erro</p>
      <p className="text-sm break-words whitespace-pre-wrap">{error}</p>
    </div>
  )
}

const DATA_BLOCK_DOWNLOAD_THRESHOLD_LINES = 10

function downloadDataBlockFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function DataBlock({
  label,
  value,
  language = "json",
  fileNameHint,
}: {
  label: string
  value: unknown
  language?: CodeEditorLanguage
  fileNameHint?: string
}) {
  if (value === null || value === undefined) return null
  const content = typeof value === "string" ? value : JSON.stringify(value, null, 2)
  if (!content) return null

  const lineCount = content.split("\n").length
  if (lineCount >= DATA_BLOCK_DOWNLOAD_THRESHOLD_LINES) {
    const extension = language === "xml" ? "xml" : "json"
    const mimeType = language === "xml" ? "application/xml" : "application/json"
    const nameSource = fileNameHint || label
    const filenameBase = nameSource
      ? nameSource
          .toLowerCase()
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)/g, "")
      : extension
    const filename = `${filenameBase}.${extension}`
    return (
      <div>
        {label && <p className="mb-1 text-xs text-muted-foreground">{label}</p>}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => downloadDataBlockFile(content, filename, mimeType)}
        >
          <Download />
          Baixar arquivo {extension.toUpperCase()} ({lineCount} linhas)
        </Button>
      </div>
    )
  }

  return (
    <div>
      {label && <p className="mb-1 text-xs text-muted-foreground">{label}</p>}
      <CodeEditor
        value={content}
        language={language}
        readOnly
        toolbar={false}
        minHeight="80px"
        className="[&_.cm-editor]:max-h-48 [&_.cm-scroller]:overflow-auto"
      />
    </div>
  )
}

function CrudDetail({ raw }: { raw: AuditLog }) {
  return (
    <DetailSection title="Alterações">
      <DataBlock label="Dados anteriores" value={raw.oldData} />
      <DataBlock label="Dados novos" value={raw.newData} />
    </DetailSection>
  )
}

function DeletionDetail({ raw }: { raw: AuditLog }) {
  const reasons = (raw.newData as { reasons?: BlockingReference[] } | null)?.reasons ?? []
  return (
    <DetailSection title="Exclusão">
      <DetailGrid>
        <DetailField label="Cadastro">{ENTITY_LABELS[raw.entity] ?? raw.entity}</DetailField>
        <DetailField label="Registro" mono>
          {raw.entityId}
        </DetailField>
        <DetailField label="Motivo / Vinculado a" full>
          {formatBlockingReferences(reasons) || "-"}
        </DetailField>
      </DetailGrid>
    </DetailSection>
  )
}

type SoapResponse = Pick<SoapLog, "xmlResponse" | "jsonResponse">

/** The feed omits the (potentially huge) response payloads — fetched here when the detail opens. */
function useSoapResponse(id: string) {
  const [state, setState] = useState<{ id: string; data: SoapResponse | null } | null>(null)
  useEffect(() => {
    let cancelled = false
    getActivitySoapResponse(id)
      .then((data) => !cancelled && setState({ id, data }))
      .catch(() => !cancelled && setState({ id, data: null }))
    return () => {
      cancelled = true
    }
  }, [id])
  return { response: state?.id === id ? state.data : null, loading: state?.id !== id }
}

function SoapDetail({ raw }: { raw: Omit<SoapLog, "xmlResponse" | "jsonResponse"> }) {
  const wsName = raw.process as WsName | null
  const entity = raw.xmlRequest ? extractEntityName(raw.xmlRequest) : null
  const { response, loading } = useSoapResponse(raw.id)

  return (
    <>
      <DetailSection title="SOAP">
        <DetailGrid>
          <DetailField label="Serviço">{wsName ? (WS_NAME_LABELS[wsName] ?? wsName) : "-"}</DetailField>
          {entity && (
            <DetailField label={entity.type === "dataserver" ? "Dataserver executado" : "Processo executado"} mono>
              {entity.name}
            </DetailField>
          )}
          <DetailField label="Endpoint (TBC)" mono full>
            {raw.dataserver || "-"}
          </DetailField>
        </DetailGrid>
        <DetailError error={raw.error} />
      </DetailSection>
      <DetailSection title="Conteúdo">
        <Tabs defaultValue="request">
          <TabsList>
            <TabsTrigger value="request">XML Requisição</TabsTrigger>
            <TabsTrigger value="response-xml">XML Resposta</TabsTrigger>
            <TabsTrigger value="response-json">JSON Resposta</TabsTrigger>
          </TabsList>
          <TabsContent value="request">
            <DataBlock
              label=""
              value={raw.xmlRequest ? safeFormatXmlDeep(raw.xmlRequest) : null}
              language="xml"
              fileNameHint="requisicao"
            />
          </TabsContent>
          <TabsContent value="response-xml">
            {loading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <DataBlock
                label=""
                value={response?.xmlResponse ? safeFormatXmlDeep(response.xmlResponse) : null}
                language="xml"
                fileNameHint="resposta"
              />
            )}
          </TabsContent>
          <TabsContent value="response-json">
            {loading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <DataBlock label="" value={response?.jsonResponse ?? null} fileNameHint="resposta" />
            )}
          </TabsContent>
        </Tabs>
      </DetailSection>
    </>
  )
}

function EmailDetail({ raw }: { raw: EmailLog }) {
  return (
    <DetailSection title="E-mail">
      <DetailGrid>
        <DetailField label="Destinatário" full>
          {raw.to}
        </DetailField>
        <DetailField label="Assunto" full>
          {raw.subject}
        </DetailField>
      </DetailGrid>
      <DetailError error={raw.error} />
    </DetailSection>
  )
}

function ApiDetail({ raw }: { raw: ApiLog }) {
  return (
    <>
      <DetailSection title="API">
        <DetailGrid>
          <DetailField label="Status HTTP">{raw.httpStatus ?? "-"}</DetailField>
          <DetailField label="URL" mono full>
            {raw.url}
          </DetailField>
        </DetailGrid>
        <DetailError error={raw.error} />
      </DetailSection>
      {(raw.requestSummary != null || raw.responseSummary != null) && (
        <DetailSection title="Conteúdo">
          <DataBlock label="Requisição" value={raw.requestSummary} />
          <DataBlock label="Resposta" value={raw.responseSummary} />
        </DetailSection>
      )}
    </>
  )
}
