/** Envio de relatórios (web integrations/report-schedules). */
import { Stack } from "expo-router"
import { useState } from "react"

import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Banner, Button, Card, Muted, Row, Screen, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { confirmAction, DEFAULT_TIME, describeSchedule, emails, LAST_DAY, Loaded, ScheduleFields, schedulePayload, sortOptions, useAct } from "@/modules/integrations/shared"
import { spacing } from "@/theme/theme"

type Template = { id: string; name: string; event: string; scope: string }
type Schedule = {
  id: string
  name: string
  templateId: string
  template: { name: string; isActive: boolean; deletedAt: string | null; event: string; scope: string }
  period: string
  clientIds: string[]
  toEmails: string[]
  ccEmails: string[]
  sendToClientEmail: boolean
  schedule: string
  scheduleTime: string | null
  dayOfMonth: number | null
  isActive: boolean
  nextRunAt: string | null
  lastRunAt: string | null
  lastRunStatus: string | null
  lastRunMessage: string | null
}
type Data = { schedules: Schedule[]; templates: Template[]; clients: { id: string; name: string; color: string }[] }

const PERIODS = [
  { id: "currentMonth", name: "Mês atual" },
  { id: "previousMonth", name: "Mês anterior" },
  { id: "last7days", name: "Últimos 7 dias" },
  { id: "last15days", name: "Últimos 15 dias" },
  { id: "last30days", name: "Últimos 30 dias" },
]
const RUN_STATUS: Record<string, { label: string; color: string }> = {
  SUCCESS: { label: "Enviado", color: "#22c55e" },
  PARTIAL: { label: "Parcial", color: "#f59e0b" },
  FAILED: { label: "Falhou", color: "#ef4444" },
  EMPTY: { label: "Sem demandas", color: "#64748b" },
}
const SORTS = sortOptions([
  ["name", "Nome"],
  ["nextRunAt", "Próximo envio"],
  ["lastRunAt", "Último envio"],
])
const kind = (t: { event: string; scope: string }) =>
  `${t.event === "CONTRACT_USAGE" ? "Consumo de horas" : "Demandas"} · ${t.scope === "ALL_CLIENTS" ? "Todos os clientes" : "Por cliente"}`

type Form = {
  id: string
  name: string
  templateId: string
  period: string
  clientIds: string[]
  to: string
  cc: string
  sendToClientEmail: boolean
  schedule: string
  scheduleTime: string
  dayOfMonth: string
  isActive: boolean
}

export default function ReportSchedulesScreen() {
  const query = useRpc<Data>("reportSchedules.page")
  const act = useAct(() => void query.refetch())
  const toast = useToast()
  const { can } = useSession()
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [sort, setSort] = useState("name:asc")
  const [history, setHistory] = useState<{ id: string; runs: { id: string; at: string; status: string; message: string; by: string }[] } | null>(null)

  return (
    <Loaded query={query}>
      {(data) => {
        const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f))
        const template = data.templates.find((t) => t.id === form?.templateId)
        const allClients = template?.scope === "ALL_CLIENTS"
        const usage = template?.event === "CONTRACT_USAGE"

        const openNew = () =>
          setForm({
            id: "",
            name: "Relatório mensal de demandas",
            templateId: data.templates[0]?.id ?? "",
            period: "currentMonth",
            clientIds: [],
            to: "",
            cc: "",
            sendToClientEmail: false,
            schedule: "MONTHLY",
            scheduleTime: DEFAULT_TIME,
            dayOfMonth: LAST_DAY,
            isActive: true,
          })

        const save = async (f: Form) => {
          setBusy(true)
          const { id, to, cc, ...rest } = f
          const payload = {
            ...rest,
            toEmails: emails(to),
            ccEmails: emails(cc),
            sendToClientEmail: allClients ? false : f.sendToClientEmail,
            ...schedulePayload(f),
          }
          const ok = id
            ? await act("reportSchedules.update", [id, payload], "Regra de envio atualizada")
            : await act("reportSchedules.create", [payload], "Regra de envio criada")
          setBusy(false)
          if (ok) setForm(null)
        }

        const send = async (row: Schedule) => {
          const preview = await act<{ allClients: boolean; periodLabel: string; clients: { name: string; to: string[] }[]; to: string[] }>(
            "reportSchedules.preview",
            [row.id]
          )
          if (!preview) return
          const who = preview.clients.length
            ? preview.allClients
              ? `1 e-mail com ${preview.clients.length} cliente(s), ${preview.periodLabel}, para ${preview.to.join(", ") || "(sem destinatário)"}.`
              : `${preview.clients.length} e-mail(s) de ${preview.periodLabel}:\n${preview.clients.map((c) => `${c.name} → ${c.to.join(", ") || "sem destinatário"}`).join("\n")}`
            : `Nenhum cliente para ${preview.periodLabel}.`
          confirmAction(`Enviar agora: ${row.name}`, who, "Enviar", () => {
            void act<{ run: { success: boolean; message: string } }>("reportSchedules.run", [row.id]).then(
              (r) => r && toast(r.run.message, r.run.success ? undefined : "error")
            )
          }, false)
        }

        const [field, direction] = sort.split(":") as ["name" | "nextRunAt" | "lastRunAt", string]
        const rows = [...data.schedules].sort(
          (a, b) => String(a[field] ?? "").localeCompare(String(b[field] ?? ""), "pt-BR") * (direction === "asc" ? 1 : -1)
        )

        return (
          <Screen keyboard refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
            <Stack.Screen options={{ title: "Envio de relatórios" }} />
            {!data.templates.length ? (
              <Banner tone="warning" message="Crie um template ativo de relatório de demandas (ou de consumo de horas para todos os clientes) antes de cadastrar uma regra." />
            ) : null}
            {form ? (
              <Card>
                <SectionTitle>{form.id ? "Editar regra" : "Nova regra"}</SectionTitle>
                <TextField label="Nome" value={form.name} onChangeText={(name) => patch({ name })} maxLength={120} />
                <PickerField
                  label="Template de e-mail"
                  options={data.templates.map((t) => ({ id: t.id, name: t.name, subtitle: kind(t) }))}
                  value={form.templateId ? [form.templateId] : []}
                  onChange={(v) => {
                    const next = data.templates.find((t) => t.id === v[0])
                    const monthly = ["currentMonth", "previousMonth"].includes(form.period)
                    patch({ templateId: v[0] ?? "", period: next?.event === "CONTRACT_USAGE" && !monthly ? "currentMonth" : form.period })
                  }}
                />
                <PickerField label="Período de referência" options={usage ? PERIODS.slice(0, 2) : PERIODS} value={[form.period]} onChange={(v) => v[0] && patch({ period: v[0] })} />
                <PickerField label="Clientes (vazio = todos)" multiple options={data.clients} value={form.clientIds} onChange={(clientIds) => patch({ clientIds })} />
                <TextField label="Para (e-mails separados por vírgula)" value={form.to} onChangeText={(to) => patch({ to })} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
                <TextField label="Cópia (CC)" value={form.cc} onChangeText={(cc) => patch({ cc })} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
                {!allClients ? (
                  <SwitchRow label="Enviar também ao e-mail do cliente" value={form.sendToClientEmail} onChange={(sendToClientEmail) => patch({ sendToClientEmail })} />
                ) : null}
                <ScheduleFields value={form} onChange={patch} />
                <SwitchRow label="Regra ativa" value={form.isActive} onChange={(isActive) => patch({ isActive })} />
                <Button title="Salvar" loading={busy} onPress={() => void save(form)} />
                <Button title="Cancelar" variant="ghost" onPress={() => setForm(null)} />
              </Card>
            ) : can("report_schedules", "create") ? (
              <Button title="Nova regra" icon="add" disabled={!data.templates.length} onPress={openNew} />
            ) : null}
            <PickerField label="Ordenar por" options={SORTS} value={[sort]} onChange={(v) => v[0] && setSort(v[0])} />
            {!rows.length ? <Muted>Nenhuma regra de envio cadastrada.</Muted> : null}
            {rows.map((row) => {
              const status = row.lastRunStatus ? RUN_STATUS[row.lastRunStatus] : null
              return (
                <Card key={row.id}>
                  <SectionTitle>{row.name}</SectionTitle>
                  <Muted>
                    {row.template.name} · {kind(row.template)}
                  </Muted>
                  <Row gap={spacing.sm} wrap>
                    {!row.template.isActive || row.template.deletedAt ? <Badge label="template inativo" color="#ef4444" /> : null}
                    {status ? <Badge label={status.label} color={status.color} /> : null}
                  </Row>
                  <Muted>
                    Para: {[...row.toEmails, ...(row.sendToClientEmail && row.template.scope !== "ALL_CLIENTS" ? ["e-mail do cliente"] : [])].join(", ") || "—"}
                  </Muted>
                  {row.ccEmails.length ? <Muted>CC: {row.ccEmails.join(", ")}</Muted> : null}
                  <Muted>
                    {describeSchedule(row)} · Período: {PERIODS.find((p) => p.id === row.period)?.name ?? row.period}
                  </Muted>
                  <Muted>
                    Próximo: {!row.isActive ? "regra desativada" : row.schedule === "NONE" ? "só manual" : row.nextRunAt ? formatDateTime(row.nextRunAt) : "—"}
                    {row.lastRunAt ? ` · Último: ${formatDateTime(row.lastRunAt)}` : ""}
                  </Muted>
                  {(row.lastRunStatus === "FAILED" || row.lastRunStatus === "PARTIAL") && row.lastRunMessage ? <Muted>{row.lastRunMessage}</Muted> : null}
                  {can("report_schedules", "update") ? (
                    <SwitchRow label="Ativa" value={row.isActive} onChange={(v) => void act("reportSchedules.setActive", [row.id, v])} />
                  ) : null}
                  <Row gap={spacing.sm} wrap>
                    {can("report_schedules", "execute") ? <Button title="Enviar agora" compact onPress={() => void send(row)} /> : null}
                    <Button
                      title="Histórico"
                      compact
                      variant="ghost"
                      onPress={() =>
                        history?.id === row.id
                          ? setHistory(null)
                          : void act<{ runs: NonNullable<typeof history>["runs"] }>("reportSchedules.history", [row.id]).then((r) => r && setHistory({ id: row.id, runs: r.runs }))
                      }
                    />
                    {can("report_schedules", "update") ? (
                      <Button
                        title="Editar"
                        compact
                        variant="secondary"
                        onPress={() =>
                          setForm({
                            id: row.id,
                            name: row.name,
                            templateId: row.templateId,
                            period: row.period,
                            clientIds: row.clientIds,
                            to: row.toEmails.join(", "),
                            cc: row.ccEmails.join(", "),
                            sendToClientEmail: row.sendToClientEmail,
                            schedule: row.schedule,
                            scheduleTime: row.scheduleTime ?? DEFAULT_TIME,
                            dayOfMonth: row.dayOfMonth ? String(row.dayOfMonth) : LAST_DAY,
                            isActive: row.isActive,
                          })
                        }
                      />
                    ) : null}
                    {can("report_schedules", "delete") ? (
                      <Button title="Excluir" compact variant="ghost" onPress={() => confirmAction("Excluir regra de envio?", "Os envios agendados desta regra deixam de acontecer.", "Excluir", () => void act("reportSchedules.delete", [row.id], "Regra excluída"))} />
                    ) : null}
                  </Row>
                  {history?.id === row.id ? (
                    <>
                      {!history.runs.length ? <Muted>Nenhum envio registrado.</Muted> : null}
                      {history.runs.map((run) => (
                        <Muted key={run.id}>
                          {formatDateTime(run.at)} · {RUN_STATUS[run.status]?.label ?? run.status} · {run.by} · {run.message || "—"}
                        </Muted>
                      ))}
                    </>
                  ) : null}
                </Card>
              )
            })}
          </Screen>
        )
      }}
    </Loaded>
  )
}
