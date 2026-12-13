/** Planilhas Google (web integrations/sheet-syncs). The service account key never comes to the app. */
import * as Clipboard from "expo-clipboard"
import { Stack } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { useState } from "react"

import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Muted, Row, Screen, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { confirmAction, DEFAULT_TIME, describeSchedule, LAST_DAY, Loaded, ScheduleFields, schedulePayload, SCHEDULES, sortOptions, toSort, useAct } from "@/modules/integrations/shared"
import { spacing } from "@/theme/theme"

type Sync = {
  id: string
  name: string
  spreadsheetUrl: string
  period: string
  clientIds: string[]
  analystIds: string[]
  schedule: string
  scheduleTime: string | null
  dayOfMonth: number | null
  syncOnDemandChange: boolean
  isActive: boolean
  nextRunAt: string | null
  lastRunAt: string | null
  lastRunStatus: string | null
  lastRunMessage: string | null
}
type Data = {
  syncs: { data: Sync[]; meta: { total: number } }
  clients: { id: string; name: string; color: string }[]
  analysts: { id: string; name: string }[]
  google: { serviceAccountEmail: string; enabled: boolean } | null
  canManageGoogle: boolean
}

const PERIODS = [
  { id: "currentMonth", name: "Mês atual" },
  { id: "previousMonth", name: "Mês anterior" },
]
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"].map((name, i) => ({ id: String(i + 1), name }))
const SORTS = sortOptions([
  ["name", "Nome"],
  ["isActive", "Status"],
  ["schedule", "Atualização"],
  ["lastRunAt", "Última atualização"],
])

type Form = {
  id: string
  name: string
  spreadsheetUrl: string
  period: string
  clientIds: string[]
  analystIds: string[]
  schedule: string
  scheduleTime: string
  dayOfMonth: string
  syncOnDemandChange: boolean
  isActive: boolean
}
const emptyForm: Form = {
  id: "",
  name: "Apontamento de horas",
  spreadsheetUrl: "",
  period: "currentMonth",
  clientIds: [],
  analystIds: [],
  schedule: "DAILY",
  scheduleTime: DEFAULT_TIME,
  dayOfMonth: LAST_DAY,
  syncOnDemandChange: true,
  isActive: true,
}

export default function SheetSyncsScreen() {
  const [filters, setFilters] = useState({ clientId: "", schedule: "", status: "", lastRunStatus: "" })
  const [sort, setSort] = useState("name:asc")
  const [search, setSearch] = useState("")
  const [pageSize, setPageSize] = useState(20)
  const query = useRpc<Data>("sheetSyncs.page", [
    { pageSize, search, sort: toSort(sort), filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) },
  ])
  const act = useAct(() => void query.refetch())
  const toast = useToast()
  const { can } = useSession()
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [run, setRun] = useState<{ id: string; month: string; year: string } | null>(null)
  const [key, setKey] = useState<string | null>(null)

  const openRun = (row: Sync) => {
    const date = new Date()
    if (row.period === "previousMonth") date.setMonth(date.getMonth() - 1, 1)
    setRun({ id: row.id, month: String(date.getMonth() + 1), year: String(date.getFullYear()) })
  }

  return (
    <Loaded query={query}>
      {(data) => {
        const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f))
        const save = async (f: Form) => {
          setBusy("save")
          const { id, ...rest } = f
          const payload = { ...rest, ...schedulePayload(f) }
          const ok = id
            ? await act("sheetSyncs.update", [id, payload], "Planilha atualizada")
            : await act("sheetSyncs.create", [payload], "Planilha cadastrada")
          setBusy(null)
          if (ok) setForm(null)
        }
        const thisYear = new Date().getFullYear()

        return (
          <Screen keyboard refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
            <Stack.Screen options={{ title: "Planilhas Google" }} />
            <Card>
              <SectionTitle>Conta de serviço do Google</SectionTitle>
              {data.google ? (
                <>
                  <Muted>Compartilhe cada planilha como Editor com {data.google.serviceAccountEmail}</Muted>
                  {!data.google.enabled ? <Badge label="desativada" color="#64748b" /> : null}
                  <Button title="Copiar e-mail" compact variant="ghost" onPress={() => void Clipboard.setStringAsync(data.google!.serviceAccountEmail).then(() => toast("E-mail copiado"))} />
                </>
              ) : (
                <Muted>Nenhuma conta de serviço configurada.</Muted>
              )}
              {data.canManageGoogle ? (
                key === null ? (
                  <Button title={data.google ? "Alterar chave" : "Configurar chave"} compact variant="secondary" onPress={() => setKey("")} />
                ) : (
                  <>
                    <TextField label="Chave JSON da conta de serviço" value={key} onChangeText={setKey} multiline autoCapitalize="none" autoCorrect={false} />
                    <Button title="Salvar chave" compact onPress={() => void act("sheetSyncs.saveGoogle", [{ serviceAccountJson: key, enabled: true }], "Conta de serviço salva").then((ok) => ok && setKey(null))} />
                    {data.google ? (
                      <Button title={data.google.enabled ? "Desativar" : "Ativar"} compact variant="ghost" onPress={() => void act("sheetSyncs.saveGoogle", [{ serviceAccountJson: "", enabled: !data.google!.enabled }], "Salvo")} />
                    ) : null}
                    <Button title="Cancelar" compact variant="ghost" onPress={() => setKey(null)} />
                  </>
                )
              ) : null}
            </Card>

            {form ? (
              <Card>
                <SectionTitle>{form.id ? "Editar planilha" : "Nova planilha"}</SectionTitle>
                <TextField label="Nome" value={form.name} onChangeText={(name) => patch({ name })} maxLength={120} />
                <TextField label="Link da planilha" value={form.spreadsheetUrl} onChangeText={(spreadsheetUrl) => patch({ spreadsheetUrl })} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
                <Button
                  title="Testar acesso"
                  compact
                  variant="ghost"
                  loading={busy === "test"}
                  disabled={!form.spreadsheetUrl || !data.google}
                  onPress={() => {
                    setBusy("test")
                    void act<{ message: string }>("sheetSyncs.testAccess", [form.spreadsheetUrl])
                      .then((r) => r && toast(r.message))
                      .finally(() => setBusy(null))
                  }}
                />
                <PickerField label="Clientes (vazio = todos)" multiple options={data.clients} value={form.clientIds} onChange={(clientIds) => patch({ clientIds })} />
                <PickerField label="Período de referência" options={PERIODS} value={[form.period]} onChange={(v) => v[0] && patch({ period: v[0] })} />
                <PickerField label="Analistas (vazio = todos)" multiple options={data.analysts} value={form.analystIds} onChange={(analystIds) => patch({ analystIds })} />
                <ScheduleFields value={form} onChange={patch} />
                <SwitchRow label="Atualizar ao lançar ou alterar demanda" value={form.syncOnDemandChange} onChange={(syncOnDemandChange) => patch({ syncOnDemandChange })} />
                <SwitchRow label="Ativa" value={form.isActive} onChange={(isActive) => patch({ isActive })} />
                <Button title="Salvar" loading={busy === "save"} onPress={() => void save(form)} />
                <Button title="Cancelar" variant="ghost" onPress={() => setForm(null)} />
              </Card>
            ) : can("sheet_syncs", "create") ? (
              <Button title="Nova planilha" icon="add" onPress={() => setForm(emptyForm)} />
            ) : null}

            <PickerField label="Cliente" clearable placeholder="Todos" options={data.clients} value={filters.clientId ? [filters.clientId] : []} onChange={(v) => setFilters((f) => ({ ...f, clientId: v[0] ?? "" }))} />
            <PickerField label="Frequência" clearable placeholder="Todas" options={SCHEDULES} value={filters.schedule ? [filters.schedule] : []} onChange={(v) => setFilters((f) => ({ ...f, schedule: v[0] ?? "" }))} />
            <PickerField label="Status" clearable placeholder="Todos" options={[{ id: "active", name: "Ativo" }, { id: "inactive", name: "Inativo" }]} value={filters.status ? [filters.status] : []} onChange={(v) => setFilters((f) => ({ ...f, status: v[0] ?? "" }))} />
            <PickerField label="Última atualização" clearable placeholder="Todas" options={[{ id: "SUCCESS", name: "Atualizada" }, { id: "FAILED", name: "Falhou" }]} value={filters.lastRunStatus ? [filters.lastRunStatus] : []} onChange={(v) => setFilters((f) => ({ ...f, lastRunStatus: v[0] ?? "" }))} />
            <PickerField label="Ordenar por" options={SORTS} value={[sort]} onChange={(v) => v[0] && setSort(v[0])} />
            <TextField label="Buscar" value={search} onChangeText={setSearch} autoCorrect={false} />

            {!data.syncs.data.length ? <Muted>Nenhuma planilha cadastrada.</Muted> : null}
            {data.syncs.data.map((row) => (
              <Card key={row.id}>
                <Row gap={spacing.sm} wrap>
                  <Badge label={row.isActive ? "Ativo" : "Inativo"} color={row.isActive ? "#22c55e" : "#6b7280"} />
                  {row.lastRunStatus ? <Badge label={row.lastRunStatus === "SUCCESS" ? "Atualizada" : "Falhou"} color={row.lastRunStatus === "SUCCESS" ? "#22c55e" : "#ef4444"} /> : null}
                </Row>
                <SectionTitle>{row.name}</SectionTitle>
                <Muted>
                  {row.clientIds.length ? row.clientIds.map((id) => data.clients.find((c) => c.id === id)?.name).filter(Boolean).join(", ") : "Todos os clientes"}
                </Muted>
                <Muted>
                  {describeSchedule(row)} · {PERIODS.find((p) => p.id === row.period)?.name ?? row.period}
                </Muted>
                {row.lastRunAt ? <Muted>Última atualização: {formatDateTime(row.lastRunAt)}. {row.lastRunMessage}</Muted> : null}
                <Row gap={spacing.sm} wrap>
                  <Button title="Abrir planilha" compact variant="ghost" onPress={() => void WebBrowser.openBrowserAsync(row.spreadsheetUrl)} />
                  {can("sheet_syncs", "execute") ? <Button title="Atualizar agora" compact disabled={!data.google} onPress={() => openRun(row)} /> : null}
                  {can("sheet_syncs", "update") ? (
                    <>
                      <Button title="Editar" compact variant="secondary" onPress={() => setForm({ id: row.id, name: row.name, spreadsheetUrl: row.spreadsheetUrl, period: row.period === "previousMonth" ? "previousMonth" : "currentMonth", clientIds: row.clientIds, analystIds: row.analystIds, schedule: row.schedule, scheduleTime: row.scheduleTime ?? DEFAULT_TIME, dayOfMonth: row.dayOfMonth ? String(row.dayOfMonth) : LAST_DAY, syncOnDemandChange: row.syncOnDemandChange, isActive: row.isActive })} />
                      <Button title={row.isActive ? "Inativar" : "Ativar"} compact variant="ghost" onPress={() => void act("sheetSyncs.setActive", [row.id, !row.isActive], "Atualizado")} />
                    </>
                  ) : null}
                  {can("sheet_syncs", "delete") ? (
                    <Button title="Excluir" compact variant="ghost" onPress={() => confirmAction("Excluir planilha?", "A regra é removida; a planilha no Google não é alterada.", "Excluir", () => void act("sheetSyncs.delete", [row.id], "Excluída"))} />
                  ) : null}
                </Row>
                {run?.id === row.id ? (
                  <>
                    <PickerField label="Mês de referência" options={MONTHS} value={[run.month]} onChange={(v) => v[0] && setRun({ ...run, month: v[0] })} />
                    <PickerField label="Ano de referência" options={[thisYear, thisYear - 1, thisYear - 2].map((y) => ({ id: String(y), name: String(y) }))} value={[run.year]} onChange={(v) => v[0] && setRun({ ...run, year: v[0] })} />
                    <Button
                      title="Atualizar"
                      compact
                      loading={busy === row.id}
                      onPress={() => {
                        setBusy(row.id)
                        void act<{ run: { success: boolean; message: string } }>("sheetSyncs.run", [row.id, { year: Number(run.year), month: Number(run.month) }])
                          .then((r) => {
                            if (!r) return
                            toast(r.run.message, r.run.success ? undefined : "error")
                            if (r.run.success) setRun(null)
                          })
                          .finally(() => setBusy(null))
                      }}
                    />
                  </>
                ) : null}
              </Card>
            ))}
            {data.syncs.data.length < data.syncs.meta.total && pageSize < 50 ? (
              <Button title="Mostrar mais" variant="ghost" onPress={() => setPageSize(50)} />
            ) : null}
          </Screen>
        )
      }}
    </Loaded>
  )
}
