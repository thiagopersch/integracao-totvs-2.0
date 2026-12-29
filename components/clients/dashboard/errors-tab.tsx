"use client"

// "Erros" tab of the client dashboard: what went wrong in Rubeus, grouped, with triage.

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { format, parseISO } from "date-fns"
import { ClipboardPlus, Loader2, Sparkles } from "lucide-react"
import { useRouter } from "next/navigation"
import {
  explainClientError,
  getClientErrorGroup,
  getClientErrors,
  listClientErrorAssignees,
  setClientErrorStatus,
  type ClientErrorGroup,
  type ClientErrors,
  type ErrorDays,
} from "@/actions/client-errors"
import { getStoredLogDetails } from "@/actions/rubeus-log-store"
import { ChartGrid, InsightChart, InsightsError, KpiCard, KpiGrid } from "@/components/dashboard/insights/insight-parts"
import { FAIL_COLOR } from "@/components/dashboard/insights/format"
import type { ErrorExplanation } from "@/services/error-explain.service"
import { LogDetailDialog } from "@/components/rubeus-logs/log-detail-dialog"
import { HeatmapCard } from "@/components/shared/charts/heatmap-card"
import { ColorBadge } from "@/components/shared/color-badge"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { StatCardsSkeleton } from "@/components/shared/skeletons"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Button } from "@/components/ui/button"
import { DateRangePicker, type DateRange } from "@/components/ui/date-range-picker"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { dash, durationSeconds, formatDurationSeconds, formatLogDate } from "@/lib/rubeus-logs/format"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import { useHasPermission } from "@/hooks/use-permissions"
import { saveDemandDraft } from "@/lib/demand-draft"
import { colored, type TabProps } from "@/components/clients/dashboard/tabs"

type Group = ClientErrors["groups"][number]
type Sync = ClientErrors["syncs"][number]
type Occurrence = ClientErrorGroup["occurrences"][number]
type Status = Group["status"]

const STATUS: Record<Status, { label: string; color: string }> = {
  NEW: { label: "Novo", color: "#dc2626" },
  ANALYSING: { label: "Em análise", color: "#d97706" },
  RESOLVED: { label: "Resolvido", color: "#16a34a" },
  IGNORED: { label: "Ignorado", color: "#64748b" },
}
const STATUS_ITEMS = (Object.keys(STATUS) as Status[]).map((value) => ({ value, label: STATUS[value].label }))
const SYNC_STATUS: Record<string, string> = {
  RUNNING: "Buscando",
  DONE: "Concluído",
  FAILED: "Falhou",
  SKIPPED: "Ignorado",
}
const COUNT = [{ key: "value", name: "Erros", color: FAIL_COLOR }]
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const HOUR_LABELS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"))
const ALL = "all"
const KEEP = "keep"
const NONE = "none"

function Choice({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={options} value={value} onValueChange={(v) => onChange(v ?? options[0].value)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

/** One picked day means that day alone, as in the log analysis screen. */
const toDays = (range: DateRange | undefined): ErrorDays | undefined =>
  range?.from
    ? { from: format(range.from, "yyyy-MM-dd"), to: format(range.to ?? range.from, "yyyy-MM-dd") }
    : undefined
const toRange = (days: ErrorDays | undefined): DateRange | undefined =>
  days && { from: parseISO(days.from), to: parseISO(days.to) }

function PeriodField({ value, onChange }: { value: DateRange | undefined; onChange: (v: DateRange | undefined) => void }) {
  return (
    <Field>
      <FieldLabel>Período</FieldLabel>
      <DateRangePicker value={value} onValueChange={onChange} placeholder="Escolha um intervalo" className="w-full" />
    </Field>
  )
}

const statusBadge = (status: Status) => <ColorBadge label={STATUS[status].label} color={STATUS[status].color} />

/** Status + note form, for one group (dialog) or the selected rows (bulk). */
function StatusForm({
  clientId,
  groupIds,
  current,
  currentAssignee,
  onSaved,
}: {
  clientId: string
  groupIds: string[]
  current?: Status
  /** Undefined in bulk edit, where "Manter" leaves each error's person untouched. */
  currentAssignee?: string
  onSaved: () => void
}) {
  const [status, setStatus] = useState<string>(current ?? "ANALYSING")
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  const [assignee, setAssignee] = useState(currentAssignee ?? KEEP)
  const [people, setPeople] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    let alive = true
    void listClientErrorAssignees(clientId).then((list) => alive && setPeople(list))
    return () => {
      alive = false
    }
  }, [clientId])

  async function save() {
    setSaving(true)
    try {
      const assigneeId = assignee === KEEP ? undefined : assignee === NONE ? "" : assignee
      const result = await setClientErrorStatus(clientId, { groupIds, status, note: note || undefined, assigneeId })
      if (!result.success) {
        toast.error(result.error)
        return
      }
      toast.success(result.changed ? "Triagem atualizada" : "Nada mudou")
      setNote("")
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid gap-3 md:grid-cols-[180px_200px_1fr_auto] md:items-start">
      <Choice label="Situação" value={status} onChange={setStatus} options={STATUS_ITEMS} />
      <Choice
        label="Responsável"
        value={assignee}
        onChange={setAssignee}
        options={[
          ...(currentAssignee === undefined ? [{ value: KEEP, label: "Manter" }] : []),
          { value: NONE, label: "Sem responsável" },
          ...people.map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
      <Field>
        <FieldLabel>Anotação (opcional)</FieldLabel>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} />
      </Field>
      <Button onClick={() => void save()} disabled={saving}>
        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
      </Button>
    </div>
  )
}

/** Only on click: the masked error text goes to the AI configured in the system. */
function ExplainError({ clientId, groupId }: { clientId: string; groupId: string }) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ErrorExplanation | null>(null)

  async function explain() {
    setLoading(true)
    try {
      const response = await explainClientError(clientId, groupId)
      if (response.success) setResult(response.explanation)
      else toast.error(response.error)
    } finally {
      setLoading(false)
    }
  }

  const list = (title: string, items: string[]) =>
    items.length > 0 && (
      <div>
        <h4 className="font-medium">{title}</h4>
        <ul className="list-disc pl-5">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    )

  return (
    <div className="space-y-2">
      <Button variant="outline" onClick={() => void explain()} disabled={loading}>
        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
        Explicar com IA
      </Button>
      {result && (
        <div className="space-y-2 break-words rounded-md border border-input p-3 text-sm">
          <p>{result.summary}</p>
          {list("Causas prováveis", result.causes)}
          {list("O que fazer", result.actions)}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">O que foi enviado à IA</summary>
            <pre className="whitespace-pre-wrap">{result.sent}</pre>
          </details>
          <p className="text-xs text-muted-foreground">Sugestão gerada por IA: confira antes de agir.</p>
        </div>
      )}
    </div>
  )
}

function GroupDialog({
  clientId,
  groupId,
  initialDays,
  onClose,
  onChanged,
}: {
  clientId: string
  groupId: string
  /** The date filter of the list the group was opened from. */
  initialDays?: ErrorDays
  onClose: () => void
  onChanged: () => void
}) {
  const [loaded, setLoaded] = useState<{ days?: ErrorDays; group: ClientErrorGroup } | null>(null)
  const [days, setDays] = useState(initialDays)
  const [draftRange, setDraftRange] = useState(() => toRange(initialDays))
  const [selected, setSelected] = useState<RubeusLogRow | null>(null)
  const router = useRouter()
  const canCreateDemand = useHasPermission("demands", "create")

  const load = useCallback(async () => {
    const result = await getClientErrorGroup(clientId, groupId, days)
    if (result) setLoaded({ days, group: result })
    else toast.error("Erro não encontrado")
  }, [clientId, groupId, days])

  useEffect(() => {
    let alive = true
    void getClientErrorGroup(clientId, groupId, days).then((result) => {
      if (alive && result) setLoaded({ days, group: result })
    })
    return () => {
      alive = false
    }
  }, [clientId, groupId, days])

  const group = loaded?.group ?? null
  const refreshing = !!loaded && loaded.days !== days

  const columns = useMemo<ColumnDef<Occurrence>[]>(
    () => [
      { accessorKey: "created_at", header: "Quando", cell: ({ row }) => formatLogDate(row.original.created_at) },
      {
        accessorKey: "description",
        header: "Descrição",
        meta: { minWidth: 200, exportValue: (r) => dash(r.description) },
        cell: ({ row }) => <TruncatedText text={dash(row.original.description)} className="max-w-[360px]" />,
      },
      { accessorKey: "person_name", header: "Candidato", cell: ({ row }) => row.original.person_name ?? "-" },
      { accessorKey: "portal_title", header: "Portal", cell: ({ row }) => row.original.portal_title ?? "-" },
      {
        accessorKey: "selective_process_title",
        header: "Processo",
        cell: ({ row }) => row.original.selective_process_title ?? "-",
      },
      {
        id: "duracao",
        accessorFn: (r) => durationSeconds(r.duration) ?? -1,
        header: "Duração",
        meta: { width: 120, align: "right", exportValue: (r) => durationSeconds(r.duration) ?? "-" },
        cell: ({ row }) => formatDurationSeconds(row.original.duration),
      },
      {
        accessorKey: "hasDetail",
        header: "Retorno",
        cell: ({ row }) => (row.original.hasDetail ? "Salvo" : "-"),
        meta: { exportValue: (r) => (r.hasDetail ? "Salvo" : "") },
      },
    ],
    []
  )

  const loadDetail = useCallback(
    async (row: RubeusLogRow) => {
      const result = await getStoredLogDetails({ clientId, ids: [row.id] })
      if (!result.success) throw new Error(result.error)
      return result.details[0] ?? null
    },
    [clientId]
  )

  return (
    <Dialog open dirty={false} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="break-words">{group?.title ?? "Carregando..."}</DialogTitle>
          <DialogDescription>
            {group
              ? [
                  loaded?.days
                    ? `${group.matched} de ${group.total} ocorrência(s) guardada(s) no período.`
                    : `${group.total} ocorrência(s) guardada(s).`,
                  group.matched > group.occurrences.length && `A lista mostra as ${group.occurrences.length} mais recentes.`,
                  "Clique em uma para ver o que foi enviado e retornado.",
                ]
                  .filter(Boolean)
                  .join(" ")
              : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-6">
          {!group ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <>
              <StatusForm
                key={`${group.status}-${group.assigneeId}`}
                clientId={clientId}
                groupIds={[group.id]}
                current={group.status}
                currentAssignee={group.assigneeId ?? NONE}
                onSaved={() => {
                  void load()
                  onChanged()
                }}
              />
              <ExplainError clientId={clientId} groupId={group.id} />
              {canCreateDemand && (
                <Button
                  variant="outline"
                  onClick={() => {
                    saveDemandDraft({ name: group.title.slice(0, 200), description: `Erro do Rubeus (${group.total} ocorrência(s)):\n${group.title}`, clientId })
                    router.push("/operations/demands")
                  }}
                >
                  <ClipboardPlus className="mr-2 h-4 w-4" /> Criar demanda
                </Button>
              )}
              <DataTable
                columns={columns}
                data={group.occurrences}
                refreshing={refreshing}
                filterPanel={
                  <DataTableFilterPanel
                    onApply={() => setDays(toDays(draftRange))}
                    onClear={() => {
                      setDraftRange(undefined)
                      setDays(undefined)
                    }}
                  >
                    <PeriodField value={draftRange} onChange={setDraftRange} />
                  </DataTableFilterPanel>
                }
                onRowClick={setSelected}
                searchPlaceholder="Buscar ocorrência..."
                emptyMessage={loaded?.days ? "Nenhuma ocorrência no período." : "Nenhuma ocorrência guardada."}
              />
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Histórico da triagem</h3>
                {!group.events.length && <p className="text-sm text-muted-foreground">Sem alterações até agora.</p>}
                <ul className="space-y-2">
                  {group.events.map((event) => (
                    <li key={event.id} className="rounded-md border border-input p-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        {statusBadge(event.toStatus)}
                        <span className="text-xs text-muted-foreground">
                          {event.userName ?? "Automático"} · {formatDate(event.createdAt)}
                        </span>
                      </div>
                      {event.note && <p className="mt-1 whitespace-pre-wrap break-words">{event.note}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </DialogBody>
        <LogDetailDialog
          row={selected}
          credentials={null}
          loadDetail={loadDetail}
          onOpenChange={(open) => !open && setSelected(null)}
        />
      </DialogContent>
    </Dialog>
  )
}

function GroupsTable({
  clientId,
  groups,
  refreshing,
  onChanged,
}: {
  clientId: string
  groups: Group[]
  refreshing: boolean
  onChanged: () => void
}) {
  const empty = { status: ALL, category: ALL, portal: ALL, range: undefined as DateRange | undefined }
  const [draft, setDraft] = useState(empty)
  const [filter, setFilter] = useState(empty)
  const [open, setOpen] = useState<string | null>(null)
  const [bulk, setBulk] = useState<{ ids: string[]; clear: () => void } | null>(null)

  const days = toDays(filter.range)
  const [ranged, setRanged] = useState<{ range: DateRange; source: Group[]; groups: Group[] } | null>(null)

  // `groups` changes when the tab reloads (period or triage), so the ranged list follows it.
  useEffect(() => {
    const range = filter.range
    const picked = toDays(range)
    if (!range || !picked) return
    let alive = true
    getClientErrors(clientId, null, picked)
      .then((data) => alive && setRanged({ range, source: groups, groups: data.groups }))
      .catch(() => {
        if (!alive) return
        toast.error("Não foi possível filtrar por data")
        setRanged({ range, source: groups, groups: [] })
      })
    return () => {
      alive = false
    }
  }, [clientId, filter.range, groups])

  const rows = filter.range ? (ranged?.groups ?? groups) : groups
  const filtering = !!filter.range && (ranged?.range !== filter.range || ranged.source !== groups)

  const categories = [...new Set(rows.map((g) => g.category))].sort((a, b) => a.localeCompare(b, "pt-BR"))
  const portals = [...new Set(rows.flatMap((g) => g.portals))].sort((a, b) => a.localeCompare(b, "pt-BR"))
  const filtered = rows.filter(
    (g) =>
      (filter.status === ALL || g.status === filter.status) &&
      (filter.category === ALL || g.category === filter.category) &&
      (filter.portal === ALL || g.portals.includes(filter.portal))
  )

  const columns = useMemo<ColumnDef<Group>[]>(
    () => [
      { accessorKey: "title", header: "Erro", meta: { minWidth: 320, flex: 1 } },
      { accessorKey: "category", header: "Categoria" },
      { accessorKey: "occurrences", header: "Ocorrências no período" },
      {
        accessorKey: "status",
        header: "Situação",
        meta: { exportValue: (g) => STATUS[g.status].label },
        cell: ({ row }) => statusBadge(row.original.status),
      },
      {
        accessorKey: "assigneeName",
        header: "Responsável",
        cell: ({ row }) => row.original.assigneeName ?? "-",
      },
      { accessorKey: "lastSeenAt", header: "Última vez", cell: ({ row }) => formatDate(row.original.lastSeenAt) },
      { accessorKey: "firstSeenAt", header: "Primeira vez", cell: ({ row }) => formatDate(row.original.firstSeenAt) },
    ],
    []
  )

  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">Erros agrupados</h2>
      <DataTable
        columns={columns}
        data={filtered}
        refreshing={refreshing || filtering}
        onRowClick={(group) => setOpen(group.id)}
        searchPlaceholder="Buscar no texto do erro..."
        emptyMessage="Nenhum erro no período."
        bulkActions={(rows, clear) => (
          <Button size="sm" variant="outline" onClick={() => setBulk({ ids: rows.map((r) => r.id), clear })}>
            Alterar situação
          </Button>
        )}
        filterPanel={
          <DataTableFilterPanel
            onApply={() => setFilter(draft)}
            onClear={() => {
              setDraft(empty)
              setFilter(empty)
            }}
          >
            <Choice
              label="Situação"
              value={draft.status}
              onChange={(status) => setDraft((d) => ({ ...d, status }))}
              options={[{ value: ALL, label: "Todas" }, ...STATUS_ITEMS]}
            />
            <Choice
              label="Categoria"
              value={draft.category}
              onChange={(category) => setDraft((d) => ({ ...d, category }))}
              options={[{ value: ALL, label: "Todas" }, ...categories.map((c) => ({ value: c, label: c }))]}
            />
            <Choice
              label="Portal"
              value={draft.portal}
              onChange={(portal) => setDraft((d) => ({ ...d, portal }))}
              options={[{ value: ALL, label: "Todos" }, ...portals.map((p) => ({ value: p, label: p }))]}
            />
            <PeriodField value={draft.range} onChange={(range) => setDraft((d) => ({ ...d, range }))} />
          </DataTableFilterPanel>
        }
      />
      {open && (
        <GroupDialog
          clientId={clientId}
          groupId={open}
          initialDays={days}
          onClose={() => setOpen(null)}
          onChanged={onChanged}
        />
      )}
      {bulk && (
        <Dialog open onOpenChange={(next) => !next && setBulk(null)}>
          <DialogContent size="md">
            <DialogHeader>
              <DialogTitle>Alterar {bulk.ids.length} erro(s)</DialogTitle>
              <DialogDescription>A situação e a anotação valem para todos os selecionados.</DialogDescription>
            </DialogHeader>
            <DialogBody className="pb-6">
              <StatusForm
                clientId={clientId}
                groupIds={bulk.ids}
                onSaved={() => {
                  bulk.clear()
                  setBulk(null)
                  onChanged()
                }}
              />
            </DialogBody>
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}

const SYNC_COLUMNS: ColumnDef<Sync>[] = [
  { accessorKey: "startedAt", header: "Busca", cell: ({ row }) => formatDate(row.original.startedAt) },
  {
    accessorKey: "trigger",
    header: "Origem",
    cell: ({ row }) => (row.original.trigger === "SCHEDULE" ? "Agendada" : "Manual"),
  },
  {
    accessorKey: "status",
    header: "Situação",
    cell: ({ row }) => SYNC_STATUS[row.original.status] ?? row.original.status,
  },
  { accessorKey: "found", header: "Erros no período" },
  { accessorKey: "newLogs", header: "Novos" },
  { accessorKey: "detailsFetched", header: "Retornos salvos" },
  { accessorKey: "error", header: "Observação", meta: { minWidth: 260 }, cell: ({ row }) => row.original.error ?? "" },
]

export function ErrorsTab({ clientId, period }: TabProps) {
  const key = `${clientId}:${period?.year ?? ""}-${period?.month ?? ""}`
  const [state, setState] = useState<{
    key: string
    version: number
    data: ClientErrors | null
    failed: boolean
  } | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    getClientErrors(clientId, period)
      .then((data) => alive && setState({ key, version, data, failed: false }))
      .catch(() => alive && setState({ key, version, data: null, failed: true }))
    return () => {
      alive = false
    }
  }, [clientId, period, key, version])

  const current = state?.key === key && state.version === version
  const data = state?.data ?? null
  if (current && state.failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={4} />
  const pending = !current

  const count = (status: Status) => data.groups.filter((g) => g.status === status).length

  return (
    <div className="space-y-4">
      {data.windowLabel && <p className="text-xs text-muted-foreground">{data.windowLabel}</p>}
      {data.truncated && (
        <p className="text-xs text-muted-foreground">
          Os gráficos consideram os 20.000 erros mais recentes do período.
        </p>
      )}
      <KpiGrid>
        <KpiCard title="Erros no período" value={data.total} tone={data.total ? "bad" : "good"} pending={pending} />
        <KpiCard title="Erros distintos" value={data.groups.length} pending={pending} />
        <KpiCard
          title="Novos (sem triagem)"
          value={count("NEW")}
          tone={count("NEW") ? "warn" : "good"}
          pending={pending}
        />
        <KpiCard title="Em análise" value={count("ANALYSING")} pending={pending} />
      </KpiGrid>
      <InsightChart
        title="Erros por dia"
        data={data.daily}
        nameKey="day"
        series={[{ key: "errors", name: "Erros", color: FAIL_COLOR }]}
        defaultKind="bar-v"
        pending={pending}
        emptyMessage="Nenhum erro guardado no período"
      />
      <ChartGrid cols={3}>
        <InsightChart
          title="Por categoria"
          data={colored(data.categories)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="bar-h"
          pending={pending}
        />
        <InsightChart
          title="Por portal"
          data={colored(data.portals)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="donut"
          pending={pending}
        />
        <InsightChart
          title="Por processo seletivo"
          data={colored(data.processes)}
          nameKey="name"
          series={COUNT}
          colorKey="color"
          defaultKind="bar-h"
          pending={pending}
        />
        <InsightChart
          title="Duração das chamadas com erro"
          data={data.durations}
          nameKey="name"
          series={COUNT}
          defaultKind="bar-v"
          pending={pending}
        />
        <InsightChart
          title="Erros novos por busca"
          data={[...data.syncs].reverse().map((s) => ({ day: s.day, novos: s.newLogs }))}
          nameKey="day"
          series={[{ key: "novos", name: "Novos", color: "var(--cat-4)" }]}
          defaultKind="bar-v"
          pending={pending}
          emptyMessage="A rotina ainda não buscou este cliente"
        />
      </ChartGrid>
      <HeatmapCard
        title="Quando os erros acontecem"
        values={data.heatmap}
        rowLabels={WEEKDAYS}
        colLabels={HOUR_LABELS}
        unit="erros"
        color={FAIL_COLOR}
        pending={pending}
      />
      <GroupsTable
        clientId={clientId}
        groups={data.groups}
        refreshing={pending}
        onChanged={() => setVersion((v) => v + 1)}
      />
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Buscas deste cliente</h2>
        <DataTable columns={SYNC_COLUMNS} data={data.syncs} emptyMessage="Nenhuma busca registrada." />
      </section>
    </div>
  )
}
