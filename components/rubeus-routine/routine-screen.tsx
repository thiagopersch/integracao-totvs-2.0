"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import type { ColumnDef } from "@tanstack/react-table"
import { Loader2, Play, Save } from "lucide-react"
import {
  runRubeusRoutine,
  saveRubeusRoutineSettings,
  setRubeusRoutineClients,
  type RubeusRoutineData,
} from "@/actions/rubeus-routine"
import { ColorBadge } from "@/components/shared/color-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { TimePicker } from "@/components/ui/time-picker"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import { StatusSwitch } from "@/components/shared/status-switch"

type HistoryRow = RubeusRoutineData["history"][number]
type ClientRow = RubeusRoutineData["clients"][number]

const ALL = "all"
const POLL_MS = 5000

const ITEM_STATUS: Record<HistoryRow["status"], { label: string; color: string }> = {
  PENDING: { label: "Na fila", color: "#64748b" },
  RUNNING: { label: "Buscando", color: "#2563eb" },
  DONE: { label: "Concluído", color: "#16a34a" },
  FAILED: { label: "Falhou", color: "#dc2626" },
  SKIPPED: { label: "Ignorado", color: "#a16207" },
}
const RUN_STATUS = {
  RUNNING: "em andamento",
  DONE: "concluída",
  PARTIAL: "concluída com falhas",
  FAILED: "falhou",
} as const
const triggerLabel = (trigger: string) => (trigger === "SCHEDULE" ? "Agendada" : "Manual")

type Option = { value: string; label: string }

function Choice({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: Option[]
  disabled?: boolean
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select
        items={options}
        value={value}
        onValueChange={(v) => onChange(v ?? options[0]?.value ?? "")}
        disabled={disabled}
      >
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

const NUMBER_FIELDS = [
  { key: "backfillDays", label: "Dias da primeira busca", min: 1, max: 30, step: 1 },
  { key: "maxDetailsPerClient", label: "Retornos por cliente", min: 0, max: 200, step: 1 },
  { key: "retentionDays", label: "Dias guardando o retorno", min: 1, max: 365, step: 1 },
  { key: "spikeMinErrors", label: "Alerta: mínimo de erros no dia", min: 1, max: 10000, step: 1 },
  { key: "spikeFactor", label: "Alerta: vezes acima da média", min: 1.1, max: 20, step: 0.1 },
] as const

function SettingsCard({ data }: { data: RubeusRoutineData }) {
  const router = useRouter()
  const [saving, startSaving] = useTransition()
  const [enabled, setEnabled] = useState(data.settings.enabled)
  const [credentialId, setCredentialId] = useState(data.settings.credentialId ?? "")
  const [runTime, setRunTime] = useState(data.settings.runTime)
  const [numbers, setNumbers] = useState(() =>
    Object.fromEntries(NUMBER_FIELDS.map((f) => [f.key, String(data.settings[f.key])]))
  )
  const readOnly = !data.access.update

  function save() {
    startSaving(async () => {
      const result = await saveRubeusRoutineSettings({
        ...numbers,
        enabled,
        runTime,
        credentialId: credentialId || null,
      })
      if (!result.success) {
        toast.error(result.error)
        return
      }
      toast.success("Configuração salva")
      router.refresh()
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Configuração</CardTitle>
        <CardDescription>
          {data.settings.enabled && data.settings.nextRunAt
            ? `Próxima execução: ${formatDate(data.settings.nextRunAt)}`
            : "Rotina desligada. Faça uma execução de um cliente antes de ligar."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <StatusSwitch id="routine-enabled" checked={enabled} onCheckedChange={setEnabled} disabled={readOnly} label="Buscar os erros todos os dias" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Choice
            label="Conta Rubeus"
            value={credentialId}
            onChange={setCredentialId}
            disabled={readOnly || !data.access.pickCredential}
            options={[
              { value: "", label: "Escolha uma conta" },
              ...data.accounts.map((a) => ({ value: a.id, label: a.label })),
            ]}
          />
          <Field>
            <FieldLabel>Horário</FieldLabel>
            <TimePicker value={runTime} onValueChange={setRunTime} disabled={readOnly} />
          </Field>
          {NUMBER_FIELDS.map((field) => (
            <Field key={field.key}>
              <FieldLabel>{field.label}</FieldLabel>
              <Input
                type="number"
                min={field.min}
                max={field.max}
                step={field.step}
                disabled={readOnly}
                value={numbers[field.key]}
                onChange={(e) => setNumbers((n) => ({ ...n, [field.key]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          A conta precisa estar sem autenticação de dois fatores e é cadastrada em{" "}
          <Link href="/admin/settings?tab=rubeus&section=accounts" className="underline">
            Contas Rubeus
          </Link>
          . O conteúdo retornado é guardado criptografado e apagado depois do prazo acima.
        </p>
        {!readOnly && (
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Salvar
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

function RunCard({ data }: { data: RubeusRoutineData }) {
  const router = useRouter()
  const [running, startRunning] = useTransition()
  const [clientId, setClientId] = useState("")
  const [maxDetails, setMaxDetails] = useState("3")
  const [confirmAll, setConfirmAll] = useState(false)
  const busy = running || data.lastRun?.status === "RUNNING"
  const ready = !!data.settings.credentialId

  function run(input: { clientId?: string; maxDetails?: string }) {
    startRunning(async () => {
      const result = await runRubeusRoutine(input)
      setConfirmAll(false)
      if (result.success) toast.success("Execução iniciada")
      else toast.error(result.error)
      router.refresh()
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Executar agora</CardTitle>
        <CardDescription>
          {data.lastRun
            ? `Última execução (${triggerLabel(data.lastRun.trigger).toLowerCase()}, ${formatDate(data.lastRun.startedAt)}): ${RUN_STATUS[data.lastRun.status]}${data.lastRun.error ? `. ${data.lastRun.error}` : ""}`
            : "Nenhuma execução até agora."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Choice
            label="Cliente"
            value={clientId}
            onChange={setClientId}
            options={[
              { value: "", label: "Escolha um cliente" },
              ...data.clients.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          <Field>
            <FieldLabel>Retornos a buscar</FieldLabel>
            <Input type="number" min={0} max={200} value={maxDetails} onChange={(e) => setMaxDetails(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !ready || !clientId} onClick={() => run({ clientId, maxDetails })}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Executar este
            cliente
          </Button>
          <Button
            variant="outline"
            disabled={busy || !ready || !data.clients.length}
            onClick={() => setConfirmAll(true)}
          >
            Executar todos
          </Button>
        </div>
        {!ready && (
          <p className="text-xs text-muted-foreground">
            Salve a configuração com uma conta Rubeus para poder executar.
          </p>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title="Executar para todos os clientes?"
        description={`A conta Rubeus entra uma vez e os clientes são consultados um por vez, com até ${data.settings.maxDetailsPerClient} retornos cada. Clientes fora da rotina são ignorados.`}
        confirmLabel="Executar"
        loading={running}
        onConfirm={() => run({})}
      />
    </Card>
  )
}

function History({ rows }: { rows: HistoryRow[] }) {
  const empty = { status: ALL, client: ALL }
  const [draft, setDraft] = useState(empty)
  const [filter, setFilter] = useState(empty)
  const clients = useMemo(
    () => [...new Map(rows.map((r) => [r.clientId, r.clientName]))].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")),
    [rows]
  )
  const filtered = rows.filter(
    (r) =>
      (filter.status === ALL || r.status === filter.status) && (filter.client === ALL || r.clientId === filter.client)
  )

  const columns = useMemo<ColumnDef<HistoryRow>[]>(
    () => [
      { accessorKey: "startedAt", header: "Execução", cell: ({ row }) => formatDate(row.original.startedAt) },
      { accessorKey: "trigger", header: "Origem", cell: ({ row }) => triggerLabel(row.original.trigger) },
      {
        accessorKey: "clientName",
        header: "Cliente",
        cell: ({ row }) => (
          <Link
            href={`/registry/clients/${row.original.clientId}`}
            className="underline decoration-dotted underline-offset-4"
          >
            {row.original.clientName}
          </Link>
        ),
      },
      {
        accessorKey: "status",
        header: "Situação",
        meta: { exportValue: (row) => ITEM_STATUS[row.status].label },
        cell: ({ row }) => (
          <ColorBadge label={ITEM_STATUS[row.original.status].label} color={ITEM_STATUS[row.original.status].color} />
        ),
      },
      { accessorKey: "found", header: "Erros no período" },
      { accessorKey: "newLogs", header: "Novos" },
      { accessorKey: "detailsFetched", header: "Retornos salvos" },
      { accessorKey: "detailsPending", header: "Sem retorno" },
      { accessorKey: "requestCount", header: "Requisições" },
      {
        accessorKey: "error",
        header: "Observação",
        meta: { minWidth: 280 },
        cell: ({ row }) => row.original.error ?? "",
      },
    ],
    []
  )

  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">Histórico</h2>
      <DataTable
        columns={columns}
        data={filtered}
        searchPlaceholder="Buscar no histórico..."
        emptyMessage="Nenhuma execução registrada."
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
              options={[
                { value: ALL, label: "Todas" },
                ...Object.entries(ITEM_STATUS).map(([value, s]) => ({ value, label: s.label })),
              ]}
            />
            <Choice
              label="Cliente"
              value={draft.client}
              onChange={(client) => setDraft((d) => ({ ...d, client }))}
              options={[{ value: ALL, label: "Todos" }, ...clients.map(([value, label]) => ({ value, label }))]}
            />
          </DataTableFilterPanel>
        }
      />
    </section>
  )
}

function Participants({ rows, canUpdate }: { rows: ClientRow[]; canUpdate: boolean }) {
  const router = useRouter()
  const [saving, startSaving] = useTransition()

  const columns = useMemo<ColumnDef<ClientRow>[]>(
    () => [
      { accessorKey: "name", header: "Cliente" },
      {
        accessorKey: "linkCrm",
        header: "Link do CRM",
        meta: { minWidth: 280 },
        cell: ({ row }) => row.original.linkCrm ?? "Sem link (não é possível buscar)",
      },
      {
        accessorKey: "rubeusRoutineEnabled",
        header: "Na rotina",
        meta: { exportValue: (row) => (row.rubeusRoutineEnabled ? "Sim" : "Não") },
        cell: ({ row }) => (
          <Switch
            checked={row.original.rubeusRoutineEnabled}
            disabled={!canUpdate || saving}
            slotProps={{ input: { "aria-label": `Incluir ${row.original.name} na rotina` } }}
            onCheckedChange={(enabled) =>
              startSaving(async () => {
                const result = await setRubeusRoutineClients({ clientIds: [row.original.id], enabled })
                if (!result.success) toast.error(result.error)
                router.refresh()
              })
            }
          />
        ),
      },
    ],
    [canUpdate, saving, router]
  )

  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">Clientes da rotina</h2>
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Buscar cliente..."
        emptyMessage="Nenhum cliente ativo."
      />
    </section>
  )
}

export function RoutineScreen({ data }: { data: RubeusRoutineData }) {
  const router = useRouter()
  const running = data.lastRun?.status === "RUNNING"

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => router.refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [running, router])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rotina de erros Rubeus"
        description="Busca diária dos logs com erro de cada cliente, usando uma conta Rubeus salva."
      />
      <SettingsCard data={data} />
      {data.access.execute && <RunCard data={data} />}
      <History rows={data.history} />
      <Participants rows={data.clients} canUpdate={data.access.update} />
    </div>
  )
}
