/** "Data Servers": checks, with read-only calls, what the TBC user can read. */
import { useRef, useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Chip, IconButton, Muted, Row, SectionTitle, TextField } from "@/components/ui"
import { spacing } from "@/theme/theme"

import { shareCsv } from "./csv"
import type { Model, Probe } from "./permission-types"
import { ContextFields } from "./sheets"
import { toContext, type ContextForm } from "./types"

type Status = "ok" | "denied" | "error" | "running" | "pending"
type State = { status: Status; message?: string }
const LABELS: Record<Status, string> = { ok: "Liberado", denied: "Negado", error: "Erro", running: "Validando…", pending: "Não validado" }
const COLORS: Record<Status, string> = { ok: "#22c55e", denied: "#ef4444", error: "#ef4444", running: "#64748b", pending: "#64748b" }
const FILTERS: Status[] = ["ok", "denied", "error", "pending"]
const CONCURRENCY = 4
const PAGE = 40

export function DataserversTab({ tbcId, model }: { tbcId: string; model: Model }) {
  const toast = useToast()
  const [context, setContext] = useState<ContextForm>({ coligate: "", branch: "", levelEducation: "" })
  const [states, setStates] = useState<Record<string, State>>({})
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState("")
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<"group" | "code" | "label" | "status">("group")
  const [limit, setLimit] = useState(PAGE)
  const run = useRef(0)
  const probes = model.dataservers
  const stateOf = (code: string): State => states[code] ?? { status: "pending" }

  const validate = async (items: Probe[], id: number) => {
    const ctx = toContext(context) ?? undefined
    setStates((prev) => ({ ...prev, ...Object.fromEntries(items.map((p) => [p.code, { status: "running" as const }])) }))
    let next = 0
    const worker = async () => {
      while (next < items.length) {
        const item = items[next++]
        let result: State
        try {
          result = await rpc<State>("permissions.validateDataserver", { tbcId, dataserverCode: item.code, context: ctx })
        } catch (error) {
          result = { status: "error", message: errorMessage(error) }
        }
        if (run.current !== id) return
        setStates((prev) => ({ ...prev, [item.code]: result }))
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker))
  }
  const validateAll = async () => {
    const id = ++run.current
    setRunning(true)
    try {
      await validate(probes, id)
      if (run.current === id) toast("Validação dos Data Servers concluída.")
    } finally {
      if (run.current === id) setRunning(false)
    }
  }
  const exportCsv = () =>
    void shareCsv(
      ["Grupo", "Data Server", "Descrição", "Status", "Mensagem"],
      probes.map((p) => [p.group, p.code, p.label, LABELS[stateOf(p.code).status], stateOf(p.code).message ?? ""]),
      `dataservers-${model.key}`
    )

  const term = search.trim().toLowerCase()
  const value = (p: Probe) => (sort === "status" ? LABELS[stateOf(p.code).status] : p[sort])
  const rows = probes
    .filter((p) => !status || stateOf(p.code).status === status)
    .filter((p) => !term || [p.code, p.label, p.group].some((v) => v.toLowerCase().includes(term)))
    .sort((a, b) => value(a).localeCompare(value(b), "pt-BR"))
  const count = (s: Status) => Object.values(states).filter((v) => v.status === s).length

  return (
    <>
      <SectionTitle>Contexto (opcional)</SectionTitle>
      <Muted>Alguns Data Servers do Educacional exigem coligada/filial/tipo de curso.</Muted>
      <ContextFields value={context} onChange={setContext} />
      <Row gap={spacing.sm} wrap>
        <Button title="Validar todos" icon="play" compact loading={running} onPress={() => void validateAll()} />
        <Button title="Exportar CSV" icon="download-outline" variant="secondary" compact onPress={exportCsv} />
      </Row>
      <Row gap={spacing.sm} wrap>
        <Badge label={`${count("ok")} liberados`} color={COLORS.ok} />
        <Badge label={`${count("denied")} negados`} color={COLORS.denied} />
        <Badge label={`${count("error")} com erro`} color={COLORS.error} />
        <Badge label={`${probes.length} no total`} color={COLORS.pending} />
      </Row>
      <PickerField
        label="Status"
        clearable
        options={FILTERS.map((s) => ({ id: s, name: LABELS[s] }))}
        value={status ? [status] : []}
        onChange={(ids) => setStatus(ids[0] ?? "")}
      />
      <TextField label="Buscar por Data Server, descrição ou grupo" value={search} onChangeText={setSearch} autoCorrect={false} />
      <Row gap={spacing.sm} wrap>
        <Muted>Ordenar:</Muted>
        {([["group", "Grupo"], ["code", "Data Server"], ["label", "Descrição"], ["status", "Status"]] as const).map(([id, label]) => (
          <Chip key={id} label={label} selected={sort === id} onPress={() => setSort(id)} />
        ))}
      </Row>
      {rows.slice(0, limit).map((p) => {
        const state = stateOf(p.code)
        return (
          <Card key={p.code} style={{ gap: spacing.xs }}>
            <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Muted>{p.group}</Muted>
                <SectionTitle>{p.code}</SectionTitle>
                <Muted>{p.label}</Muted>
              </View>
              <Badge label={LABELS[state.status]} color={COLORS[state.status]} />
              <IconButton
                icon="refresh"
                label="Validar novamente"
                onPress={() => state.status !== "running" && void validate([p], run.current)}
              />
            </Row>
            {state.message ? <Muted>{state.message}</Muted> : null}
          </Card>
        )
      })}
      {!rows.length ? <Muted>Nenhum Data Server para os filtros aplicados.</Muted> : null}
      {rows.length > limit ? <Button title={`Mostrar mais (${rows.length - limit})`} variant="secondary" compact onPress={() => setLimit(limit + PAGE)} /> : null}
    </>
  )
}
