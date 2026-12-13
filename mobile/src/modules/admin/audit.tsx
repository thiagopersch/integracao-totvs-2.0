/** Auditoria (web settings/audit): CRUD, SOAP, e-mail, API and blocked deletions in one list. */
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpc, rpcWithTimeout, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { DateField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Muted, Row, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { confirmAction, Loaded } from "@/modules/integrations/shared"
import { spacing } from "@/theme/theme"

type Entry = {
  id: string
  source: string
  summary: string
  actorName: string | null
  status: "OK" | "ERROR" | "SKIPPED"
  durationMs: number | null
  createdAt: string
  raw: Record<string, unknown>
}
type Data = { data: Entry[]; meta: { total: number } }
type Option = { value: string; label: string }
type Options = {
  clients: { id: string; name: string }[]
  tbcs: { id: string; name: string; clientId: string }[]
  tipos: Option[]
  methods: string[]
  statusCodes: number[]
  dataserverProcesses: Option[]
  entities: Record<string, string>
}

const SOURCES = [
  { id: "CRUD", name: "CRUD" },
  { id: "SOAP", name: "SOAP" },
  { id: "EMAIL", name: "E-mail" },
  { id: "API", name: "API" },
  { id: "DELETION", name: "Exclusão" },
]
const STATUS = { OK: ["OK", "#22c55e"], ERROR: ["Erro", "#ef4444"], SKIPPED: ["Ignorado", "#6b7280"] } as const
const SYMBOLS = [
  { id: "CRUD_OK", name: "CRUD — OK" },
  { id: "EMAIL_SENT", name: "E-mail — Enviado" },
  { id: "EMAIL_FAILED", name: "E-mail — Falhou" },
  { id: "EMAIL_SKIPPED", name: "E-mail — Ignorado" },
  { id: "DELETION_BLOCKED", name: "Exclusão — Bloqueada" },
]
const byValue = (list: Option[]) => list.map((o) => ({ id: o.value, name: o.label }))
const text = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 2))

function Details({ entry, entities }: { entry: Entry; entities: Record<string, string> }) {
  const [response, setResponse] = useState<string | null>(null)
  const toast = useToast()
  const raw = entry.raw
  const fields: [string, unknown][] = [
    ["Cadastro", typeof raw.entity === "string" ? (entities[raw.entity] ?? raw.entity) : null],
    ["Registro", raw.entityId],
    ["Endpoint (TBC)", entry.source === "SOAP" ? raw.dataserver : null],
    ["Método", raw.method ?? raw.httpMethod],
    ["URL", raw.url],
    ["Destinatário", raw.to],
    ["Assunto", raw.subject],
    ["Erro", raw.error],
    ["Dados anteriores", raw.oldData],
    ["Dados novos", raw.newData],
    ["XML enviado", raw.xmlRequest],
    ["Requisição", raw.requestBody],
    ["Resposta", raw.responseBody],
  ]
  return (
    <>
      {fields
        .filter(([, value]) => value != null && value !== "")
        .map(([label, value]) => (
          <Muted key={label}>
            {label}: {text(value).slice(0, 4000)}
          </Muted>
        ))}
      {entry.source === "SOAP" ? (
        response === null ? (
          <Button
            title="Ver resposta SOAP"
            compact
            variant="ghost"
            onPress={() =>
              void rpc<{ response: unknown }>("activity.soapResponse", entry.id)
                .then((r) => setResponse(r.response ? text(r.response).slice(0, 8000) : "Sem resposta"))
                .catch((e) => toast(errorMessage(e), "error"))
            }
          />
        ) : (
          <Muted>{response}</Muted>
        )
      ) : null}
    </>
  )
}

export function Audit({ source }: { source?: string }) {
  const [filters, setFilters] = useState<Record<string, string>>(source ? { source } : {})
  const [status, setStatus] = useState<string[]>([])
  const [minDuration, setMinDuration] = useState("")
  const [direction, setDirection] = useState("desc")
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<string | null>(null)
  const { can } = useSession()
  const toast = useToast()
  const options = useRpc<Options>("activity.options", [])
  const query = useRpc<Data>("activity.list", [
    page,
    { ...filters, status: status.length ? status : undefined, minDurationMs: minDuration ? Number(minDuration) * 1000 : undefined },
    direction,
  ])
  const set = (key: string, value: string) => {
    setPage(1)
    setFilters((f) => ({ ...f, [key]: value }))
  }
  const select = (key: string, label: string, list: { id: string; name: string }[]) => (
    <PickerField label={label} clearable placeholder="Todos" options={list} value={filters[key] ? [filters[key]] : []} onChange={(v) => set(key, v[0] ?? "")} />
  )

  const reexecute = (entry: Entry) =>
    confirmAction(
      "Reexecutar chamada SOAP",
      "A chamada será feita de novo, com AutenticaAcesso e CheckServiceActivity antes do método de destino.",
      "Reexecutar",
      async () => {
        try {
          await rpcWithTimeout(120_000, "activity.reexecute", entry.id)
          toast("Reexecução concluída")
          void query.refetch()
        } catch (e) {
          toast(errorMessage(e), "error")
        }
      },
      false
    )

  return (
    <>
      {select("source", "Fonte", SOURCES)}
      {select("clientId", "Cliente", options.data?.clients ?? [])}
      {select("tbcId", "TBC", (options.data?.tbcs ?? []).filter((t) => !filters.clientId || t.clientId === filters.clientId))}
      {select("tipo", "Tipo", byValue(options.data?.tipos ?? []))}
      {select("method", "Método", (options.data?.methods ?? []).map((m) => ({ id: m, name: m })))}
      {select("dataserverProcess", "Dataserver / Processo", byValue(options.data?.dataserverProcesses ?? []))}
      <PickerField
        label="Status"
        multiple
        clearable
        placeholder="Todos"
        options={[...SYMBOLS, ...(options.data?.statusCodes ?? []).map((c) => ({ id: String(c), name: String(c) }))]}
        value={status}
        onChange={(v) => {
          setPage(1)
          setStatus(v)
        }}
      />
      <PickerField label="Ordenar por data" options={[{ id: "desc", name: "Mais recentes" }, { id: "asc", name: "Mais antigas" }]} value={[direction]} onChange={(v) => v[0] && setDirection(v[0])} />
      <DateField label="De" value={filters.dateFrom ?? ""} onChange={(v) => set("dateFrom", v)} />
      <DateField label="Até" value={filters.dateTo ?? ""} onChange={(v) => set("dateTo", v)} />
      <TextField label="Duração mínima (s)" value={minDuration} onChangeText={setMinDuration} keyboardType="number-pad" />
      <TextField label="Buscar" value={filters.search ?? ""} onChangeText={(v) => set("search", v)} autoCorrect={false} autoCapitalize="none" />
      <Button
        title="Limpar filtros"
        compact
        variant="ghost"
        onPress={() => {
          setFilters({})
          setStatus([])
          setMinDuration("")
          setPage(1)
        }}
      />
      <Loaded query={query}>
        {(data) => (
          <>
            <Muted>{data.meta.total} registros</Muted>
            {data.data.map((entry) => (
              <Card key={`${entry.source}-${entry.id}`}>
                <Row gap={spacing.sm} wrap>
                  <Badge label={SOURCES.find((s) => s.id === entry.source)?.name ?? entry.source} color="#3b82f6" />
                  <Badge label={STATUS[entry.status][0]} color={STATUS[entry.status][1]} />
                </Row>
                <Muted>{entry.summary}</Muted>
                <Muted>
                  {formatDateTime(entry.createdAt)} · {entry.actorName || "Sistema"}
                  {entry.durationMs != null ? ` · ${(entry.durationMs / 1000).toFixed(1)} s` : ""}
                </Muted>
                <Row gap={spacing.sm} wrap>
                  <Button title={open === entry.id ? "Fechar" : "Detalhes"} compact variant="secondary" onPress={() => setOpen(open === entry.id ? null : entry.id)} />
                  {entry.source === "SOAP" && can("soap", "execute") ? <Button title="Reexecutar" compact variant="ghost" onPress={() => reexecute(entry)} /> : null}
                </Row>
                {open === entry.id ? <Details entry={entry} entities={options.data?.entities ?? {}} /> : null}
              </Card>
            ))}
            <Row gap={spacing.sm} wrap>
              <Button title="Anterior" compact variant="secondary" disabled={page === 1} onPress={() => setPage(page - 1)} />
              <Muted>
                Página {page} de {Math.max(1, Math.ceil(data.meta.total / 20))}
              </Muted>
              <Button title="Próxima" compact variant="secondary" disabled={page * 20 >= data.meta.total} onPress={() => setPage(page + 1)} />
            </Row>
          </>
        )}
      </Loaded>
    </>
  )
}
