/** Rotina de erros Rubeus (web rubeus/routine). */
import { Stack } from "expo-router"
import { useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { TimeField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import {
  Badge,
  Banner,
  Button,
  Card,
  ErrorState,
  Muted,
  Row,
  Screen,
  SectionTitle,
  SegmentedControl,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { spacing } from "@/theme/theme"

type ItemStatus = "PENDING" | "RUNNING" | "DONE" | "FAILED" | "SKIPPED"
type Data = {
  access: { update: boolean; execute: boolean; pickCredential: boolean }
  settings: {
    credentialId: string | null
    enabled: boolean
    runTime: string
    nextRunAt: string | null
    backfillDays: number
    maxDetailsPerClient: number
    retentionDays: number
    spikeMinErrors: number
    spikeFactor: number
  }
  accounts: { id: string; label: string }[]
  clients: { id: string; name: string; linkCrm: string | null; rubeusRoutineEnabled: boolean }[]
  lastRun: { status: "RUNNING" | "DONE" | "PARTIAL" | "FAILED"; trigger: string; startedAt: string; error: string | null } | null
  history: {
    id: string
    clientId: string
    clientName: string
    trigger: string
    startedAt: string
    status: ItemStatus
    found: number
    newLogs: number
    detailsFetched: number
    detailsPending: number
    requestCount: number
    error: string | null
  }[]
}

const ITEM_STATUS: Record<ItemStatus, { label: string; color: string }> = {
  PENDING: { label: "Na fila", color: "#64748b" },
  RUNNING: { label: "Buscando", color: "#2563eb" },
  DONE: { label: "Concluído", color: "#16a34a" },
  FAILED: { label: "Falhou", color: "#dc2626" },
  SKIPPED: { label: "Ignorado", color: "#a16207" },
}
const RUN_STATUS = { RUNNING: "em andamento", DONE: "concluída", PARTIAL: "concluída com falhas", FAILED: "falhou" }
const NUMBERS = [
  ["backfillDays", "Dias da primeira busca (1 a 30)"],
  ["maxDetailsPerClient", "Retornos por cliente (0 a 200)"],
  ["retentionDays", "Dias guardando o retorno (1 a 365)"],
  ["spikeMinErrors", "Alerta: mínimo de erros no dia"],
  ["spikeFactor", "Alerta: vezes acima da média"],
] as const
const triggerLabel = (trigger: string) => (trigger === "SCHEDULE" ? "Agendada" : "Manual")
const PAGE = 20

export default function RoutineScreen() {
  const query = useRpc<Data>("rubeusRoutine.get", [], {
    // A running routine is followed like on the web.
    refetchInterval: (q) => (q.state.data?.lastRun?.status === "RUNNING" ? 5000 : false),
  })
  if (query.isPending) {
    return (
      <Screen>
        <SkeletonList />
      </Screen>
    )
  }
  if (!query.data) {
    return (
      <Screen>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Screen>
    )
  }
  return <Routine data={query.data} refresh={() => void query.refetch()} refreshing={query.isRefetching} />
}

function Routine({ data, refresh, refreshing }: { data: Data; refresh: () => void; refreshing: boolean }) {
  const toast = useToast()
  const [tab, setTab] = useState<"run" | "settings" | "clients">("run")
  const [settings, setSettings] = useState(() => ({
    enabled: data.settings.enabled,
    credentialId: data.settings.credentialId ?? "",
    runTime: data.settings.runTime,
    ...(Object.fromEntries(NUMBERS.map(([key]) => [key, String(data.settings[key])])) as Record<(typeof NUMBERS)[number][0], string>),
  }))
  const [clientId, setClientId] = useState("")
  const [maxDetails, setMaxDetails] = useState("3")
  const [busy, setBusy] = useState(false)
  const [statusFilter, setStatusFilter] = useState("")
  const [clientFilter, setClientFilter] = useState("")
  const [shown, setShown] = useState(PAGE)
  const [search, setSearch] = useState("")

  const running = data.lastRun?.status === "RUNNING"
  const ready = !!data.settings.credentialId
  const readOnly = !data.access.update

  const act = async (name: string, body: unknown, success: string) => {
    setBusy(true)
    try {
      await rpc(name, body)
      toast(success)
      refresh()
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  const runAll = () =>
    Alert.alert(
      "Executar para todos os clientes?",
      `A conta Rubeus entra uma vez e os clientes são consultados um por vez, com até ${data.settings.maxDetailsPerClient} retornos cada. Clientes fora da rotina são ignorados.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Executar", onPress: () => void act("rubeusRoutine.run", {}, "Execução iniciada") },
      ]
    )

  const history = data.history.filter(
    (r) => (!statusFilter || r.status === statusFilter) && (!clientFilter || r.clientId === clientFilter)
  )
  const historyClients = [...new Map(data.history.map((r) => [r.clientId, r.clientName]))]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
  const term = search.trim().toLowerCase()

  return (
    <Screen keyboard refreshing={refreshing} onRefresh={refresh}>
      <Stack.Screen options={{ title: "Rotina de erros" }} />
      <SegmentedControl
        options={[
          { value: "run", label: "Execuções" },
          { value: "settings", label: "Configuração" },
          { value: "clients", label: "Clientes" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "settings" ? (
        <Card>
          <Muted>
            {data.settings.enabled && data.settings.nextRunAt
              ? `Próxima execução: ${formatDateTime(data.settings.nextRunAt)}`
              : "Rotina desligada. Faça uma execução de um cliente antes de ligar."}
          </Muted>
          {readOnly ? <Muted>Você pode apenas consultar a configuração.</Muted> : null}
          <SwitchRow
            label="Buscar os erros todos os dias"
            value={settings.enabled}
            onChange={(enabled) => !readOnly && setSettings((s) => ({ ...s, enabled }))}
          />
          <PickerField
            label="Conta Rubeus"
            disabled={readOnly || !data.access.pickCredential}
            options={data.accounts.map((a) => ({ id: a.id, name: a.label }))}
            value={settings.credentialId ? [settings.credentialId] : []}
            onChange={(v) => setSettings((s) => ({ ...s, credentialId: v[0] ?? "" }))}
          />
          <TimeField label="Horário" value={settings.runTime} disabled={readOnly} onChange={(runTime) => setSettings((s) => ({ ...s, runTime }))} />
          {NUMBERS.map(([key, label]) => (
            <TextField
              key={key}
              label={label}
              keyboardType="decimal-pad"
              editable={!readOnly}
              value={settings[key]}
              onChangeText={(v) => setSettings((s) => ({ ...s, [key]: v.replace(",", ".") }))}
            />
          ))}
          <Muted>
            A conta precisa estar sem autenticação de dois fatores e é cadastrada em Contas Rubeus. O conteúdo retornado
            é guardado criptografado e apagado depois do prazo acima.
          </Muted>
          {!readOnly ? (
            <Button
              title="Salvar"
              loading={busy}
              onPress={() => void act("rubeusRoutine.save", { ...settings, credentialId: settings.credentialId || null }, "Configuração salva")}
            />
          ) : null}
        </Card>
      ) : null}

      {tab === "run" ? (
        <>
          {data.access.execute ? (
            <Card>
              <SectionTitle>Executar agora</SectionTitle>
              <Muted>
                {data.lastRun
                  ? `Última execução (${triggerLabel(data.lastRun.trigger).toLowerCase()}, ${formatDateTime(data.lastRun.startedAt)}): ${RUN_STATUS[data.lastRun.status]}${data.lastRun.error ? `. ${data.lastRun.error}` : ""}`
                  : "Nenhuma execução até agora."}
              </Muted>
              <PickerField
                label="Cliente"
                clearable
                options={data.clients.map((c) => ({ id: c.id, name: c.name }))}
                value={clientId ? [clientId] : []}
                onChange={(v) => setClientId(v[0] ?? "")}
              />
              <TextField label="Retornos a buscar (0 a 200)" value={maxDetails} onChangeText={setMaxDetails} keyboardType="number-pad" />
              <Button
                title="Executar este cliente"
                loading={busy || running}
                disabled={busy || running || !ready || !clientId}
                onPress={() => void act("rubeusRoutine.run", { clientId, maxDetails }, "Execução iniciada")}
              />
              <Button title="Executar todos" variant="secondary" disabled={busy || running || !ready || !data.clients.length} onPress={runAll} />
              {!ready ? <Banner tone="warning" message="Salve a configuração com uma conta Rubeus para poder executar." /> : null}
            </Card>
          ) : null}
          <Card>
            <SectionTitle>Histórico</SectionTitle>
            <PickerField
              label="Situação"
              clearable
              placeholder="Todas"
              options={Object.entries(ITEM_STATUS).map(([id, s]) => ({ id, name: s.label, color: s.color }))}
              value={statusFilter ? [statusFilter] : []}
              onChange={(v) => {
                setStatusFilter(v[0] ?? "")
                setShown(PAGE)
              }}
            />
            <PickerField
              label="Cliente"
              clearable
              placeholder="Todos"
              options={historyClients}
              value={clientFilter ? [clientFilter] : []}
              onChange={(v) => {
                setClientFilter(v[0] ?? "")
                setShown(PAGE)
              }}
            />
            {!history.length ? <Muted>Nenhuma execução registrada.</Muted> : null}
          </Card>
          {history.slice(0, shown).map((r) => (
            <Card key={r.id}>
              <Row wrap gap={spacing.sm}>
                <Badge label={ITEM_STATUS[r.status].label} color={ITEM_STATUS[r.status].color} />
                <Muted>
                  {formatDateTime(r.startedAt)} · {triggerLabel(r.trigger)}
                </Muted>
              </Row>
              <SectionTitle>{r.clientName}</SectionTitle>
              <Muted>
                Erros no período: {r.found} · Novos: {r.newLogs} · Retornos salvos: {r.detailsFetched} · Sem retorno: {r.detailsPending} · Requisições: {r.requestCount}
              </Muted>
              {r.error ? <Muted>{r.error}</Muted> : null}
            </Card>
          ))}
          {history.length > shown ? <Button title="Mostrar mais" variant="ghost" onPress={() => setShown((n) => n + PAGE)} /> : null}
        </>
      ) : null}

      {tab === "clients" ? (
        <>
          <TextField label="Buscar cliente" value={search} onChangeText={setSearch} autoCorrect={false} />
          {data.clients
            .filter((c) => !term || c.name.toLowerCase().includes(term))
            .map((c) => (
              <Card key={c.id}>
                <SwitchRow
                  label={c.name}
                  description={c.linkCrm ?? "Sem link (não é possível buscar)"}
                  value={c.rubeusRoutineEnabled}
                  onChange={(enabled) => {
                    if (!readOnly && !busy)
                      void act("rubeusRoutine.setClients", { clientIds: [c.id], enabled }, "Clientes da rotina atualizados")
                  }}
                />
              </Card>
            ))}
          {!data.clients.length ? <Muted>Nenhum cliente ativo.</Muted> : null}
        </>
      ) : null}
    </Screen>
  )
}
