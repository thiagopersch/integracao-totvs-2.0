/** Visão geral: charter, risks (with the 5×5 matrix), summary, contract, team, phases and milestones. */
import { router } from "expo-router"
import { useState } from "react"
import { Alert, Pressable, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { DateField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Avatar, Badge, Button, Card, IconButton, InfoRow, Muted, ProgressBar, Row, SectionTitle, Skeleton, TextField } from "@/components/ui"
import { formatDate } from "@/lib/format"
import { usageColor } from "@/lib/labels"
import { Markdown } from "@/modules/assistant/markdown"
import { font, spacing, useTheme, withAlpha } from "@/theme/theme"

import { formatFieldValue } from "./fields"
import {
  RISK_SCALE_COLORS,
  RISK_SCALE_LABELS,
  RISK_STATUS_COLORS,
  RISK_STATUS_LABELS,
  byPriority,
  dateKey,
  hours,
  riskSeverity,
  taskKey,
} from "./shared"
import type { Risk, TaskRow, Workspace } from "./types"
import type { DashboardData } from "./dashboard"

const SCALE = [1, 2, 3, 4, 5]
const day = (value: string | null, empty = "?") => (value ? formatDate(dateKey(value)) : empty)

export function Overview({ workspace, tasks }: { workspace: Workspace; tasks: TaskRow[] }) {
  const { colors } = useTheme()
  const toast = useToast()
  const { project, projectDefs, users, can } = workspace
  const risks = useRpc<Risk[]>("projects.risks", [project.id])
  const dashboard = useRpc<DashboardData>("projects.dashboard", [project.id])
  const [editing, setEditing] = useState<Risk | "new" | null>(null)
  const remove = useRpcMutation("projects.deleteRisk")
  const usage = dashboard.data?.usage
  const milestones = tasks
    .filter((t) => t.isMilestone)
    .sort((a, b) => byPriority(a, b) || (dateKey(a.dueDate) || "9999").localeCompare(dateKey(b.dueDate) || "9999"))
  const charter = [
    ["Descrição", project.description],
    ["Objetivo / justificativa", project.objective],
    ["Escopo", project.scope],
    ["Fora do escopo", project.outOfScope],
    ["Premissas e restrições", project.assumptions],
    ["Critérios de sucesso", project.successCriteria],
  ].filter((c): c is [string, string] => !!c[1])
  const open = (risks.data ?? []).filter((r) => r.status !== "CLOSED")

  const confirmDelete = (risk: Risk) =>
    Alert.alert("Excluir risco", `Excluir o risco "${risk.title}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          remove.mutate([project.id, risk.id], {
            onSuccess: () => toast("Risco excluído"),
            onError: (err) => toast(errorMessage(err), "error"),
          }),
      },
    ])

  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <SectionTitle>Termo de abertura</SectionTitle>
        {charter.length ? (
          charter.map(([label, value]) => (
            <View key={label} style={{ gap: 4 }}>
              <Muted style={{ fontWeight: "700" }}>{label}</Muted>
              <Markdown>{value}</Markdown>
            </View>
          ))
        ) : (
          <Muted>Objetivo, escopo, premissas e critérios de sucesso ainda não foram preenchidos.</Muted>
        )}
      </Card>

      <Card>
        <SectionTitle
          action={can.updateProject ? <Button title="Novo risco" compact variant="secondary" icon="add" onPress={() => setEditing("new")} /> : undefined}
        >
          Riscos
        </SectionTitle>
        {risks.isPending ? <Skeleton height={60} /> : null}
        {risks.data && !risks.data.length ? <Muted>Nenhum risco registrado. Identifique o que pode atrasar o projeto.</Muted> : null}
        {(risks.data ?? []).map((risk) => {
          const severity = riskSeverity(risk.probability, risk.impact)
          return (
            <View key={risk.id} style={{ gap: 4, opacity: risk.status === "CLOSED" ? 0.6 : 1 }}>
              <Row wrap gap={6}>
                <View>
                  <Badge label={`${severity.label} · ${risk.probability * risk.impact}`} color={severity.color} />
                </View>
                <View>
                  <Badge label={RISK_STATUS_LABELS[risk.status]} color={RISK_STATUS_COLORS[risk.status]} />
                </View>
                {risk.source === "AUTO" ? <Muted style={{ fontSize: 12 }}>Automático</Muted> : null}
              </Row>
              <Row style={{ alignItems: "flex-start" }}>
                <Text style={[font.body, { flex: 1, color: colors.text, fontWeight: "600" }]}>{risk.title}</Text>
                {can.updateProject ? (
                  <>
                    <IconButton icon="pencil-outline" label={`Editar ${risk.title}`} onPress={() => setEditing(risk)} />
                    <IconButton icon="trash-outline" label={`Excluir ${risk.title}`} onPress={() => confirmDelete(risk)} />
                  </>
                ) : null}
              </Row>
              {risk.source === "AUTO" && risk.description ? <Muted>{risk.description}</Muted> : null}
              {risk.mitigationPlan ? <Muted>Resposta: {risk.mitigationPlan}</Muted> : null}
              <Muted style={{ fontSize: 12 }}>
                {risk.owner?.name ?? "Sem responsável"}
                {risk.dueDate ? ` · revisar até ${day(risk.dueDate)}` : ""}
              </Muted>
            </View>
          )
        })}
        {open.length ? (
          <View style={{ gap: 4 }}>
            <Muted style={{ fontSize: 12 }}>Probabilidade (linhas) × impacto (colunas)</Muted>
            {[...SCALE].reverse().map((p) => (
              <View key={p} style={{ flexDirection: "row", gap: 4 }}>
                {SCALE.map((i) => {
                  const count = open.filter((r) => r.probability === p && r.impact === i).length
                  return (
                    <View
                      key={i}
                      style={{
                        flex: 1,
                        height: 28,
                        borderRadius: 4,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: withAlpha(riskSeverity(p, i).color, count ? 0.45 : 0.12),
                      }}
                    >
                      <Text style={[font.small, { color: colors.text, fontWeight: "700" }]}>{count || ""}</Text>
                    </View>
                  )
                })}
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Resumo</SectionTitle>
        <InfoRow label="Cliente">{project.client?.name ?? "Projeto interno"}</InfoRow>
        <InfoRow label="Patrocinador">{project.sponsorName ?? "-"}</InfoRow>
        <InfoRow label="Gerente">{project.manager?.name ?? "-"}</InfoRow>
        <InfoRow label="Previsto">{`${day(project.plannedStartDate)} → ${day(project.plannedEndDate)}`}</InfoRow>
        <InfoRow label="Real">{`${day(project.actualStartDate, "-")} → ${day(project.actualEndDate, "-")}`}</InfoRow>
        <InfoRow label="Horas">{`${hours(project.loggedHours)}${project.budgetHours ? ` / ${hours(project.budgetHours)}` : ""}`}</InfoRow>
        {usage ? (
          <View style={{ gap: 4 }}>
            <Muted>
              Contrato do cliente (mês): {hours(usage.usedHours)} de {hours(usage.contractedHours)} ({Math.floor(usage.percent)}%)
            </Muted>
            <ProgressBar value={usage.percent} color={usageColor(usage.percent)} />
          </View>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>{`Equipe (${project.members.length})`}</SectionTitle>
        {!project.members.length ? <Muted>Nenhum membro.</Muted> : null}
        {project.members.map((m) => (
          <Row key={m.userId} gap={spacing.md}>
            <Avatar name={m.name} size={32} />
            <Text style={[font.body, { flex: 1, color: colors.text }]}>{m.name}</Text>
            {project.manager?.id === m.userId ? <Muted>Gerente</Muted> : null}
          </Row>
        ))}
      </Card>

      {project.phases.length ? (
        <Card>
          <SectionTitle>Fases</SectionTitle>
          {project.phases.map((phase) => {
            const own = tasks.filter((t) => t.phaseId === phase.id && t.status !== "CANCELLED")
            const percent = own.length ? (own.filter((t) => t.status === "DONE").length / own.length) * 100 : 0
            return (
              <View key={phase.id} style={{ gap: 4 }}>
                <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>{phase.name}</Text>
                <Muted style={{ fontSize: 12 }}>
                  {day(phase.startDate)} → {day(phase.endDate)} · {Math.round(percent)}%
                </Muted>
                <ProgressBar value={percent} color={phase.color} />
              </View>
            )
          })}
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Marcos</SectionTitle>
        {!milestones.length ? <Muted>Marque tarefas-chave como “marco” para acompanhá-las aqui.</Muted> : null}
        {milestones.map((task) => (
          <Pressable
            key={task.id}
            onPress={() => router.push({ pathname: "/projects/task", params: { projectId: project.id, id: task.id } })}
          >
            <Text style={[font.body, { color: colors.text }]}>◆ {task.title}</Text>
            <Muted style={{ fontSize: 12 }}>
              {taskKey(project.code, task.number)} · {day(task.dueDate, "-")} · {project.stages.find((s) => s.id === task.stageId)?.name ?? ""}
            </Muted>
          </Pressable>
        ))}
      </Card>

      {projectDefs.some((d) => formatFieldValue(d, project.customFields[d.id], users)) ? (
        <Card>
          <SectionTitle>Informações complementares</SectionTitle>
          {projectDefs.map((d) => {
            const value = formatFieldValue(d, project.customFields[d.id], users)
            return value ? (
              <InfoRow key={d.id} label={d.label}>
                {value}
              </InfoRow>
            ) : null
          })}
        </Card>
      ) : null}

      {editing ? (
        <RiskSheet key={editing === "new" ? "new" : editing.id} workspace={workspace} risk={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </View>
  )
}

function RiskSheet({ workspace, risk, onClose }: { workspace: Workspace; risk: Risk | null; onClose: () => void }) {
  const toast = useToast()
  const save = useRpcMutation("projects.saveRisk")
  const [form, setForm] = useState({
    title: risk?.title ?? "",
    description: risk?.description ?? "",
    probability: risk?.probability ?? 3,
    impact: risk?.impact ?? 3,
    status: risk?.status ?? "OPEN",
    ownerId: risk?.ownerId ?? "",
    mitigationPlan: risk?.mitigationPlan ?? "",
    dueDate: dateKey(risk?.dueDate),
  })
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }))
  const severity = riskSeverity(form.probability, form.impact)
  const scale = SCALE.map((n) => ({ id: String(n), name: `${n} — ${RISK_SCALE_LABELS[n]}`, color: RISK_SCALE_COLORS[n] }))

  return (
    <SheetModal
      visible
      title={risk ? "Editar risco" : "Novo risco"}
      onClose={onClose}
      applyLabel="Salvar"
      applyLoading={save.isPending}
      applyDisabled={!form.title.trim()}
      onApply={() =>
        save.mutate([workspace.project.id, risk?.id ?? null, form], {
          onSuccess: () => {
            toast(risk ? "Risco atualizado" : "Risco registrado")
            onClose()
          },
          onError: (err) => toast(errorMessage(err), "error"),
        })
      }
    >
      <TextField label="Risco" value={form.title} onChangeText={(t) => set("title", t)} placeholder="Ex.: Atraso na liberação do ambiente" required />
      <TextField label="Causa / impacto esperado" value={form.description} onChangeText={(t) => set("description", t)} multiline />
      <PickerField label="Probabilidade" options={scale} value={[String(form.probability)]} onChange={(ids) => set("probability", Number(ids[0]) || 3)} />
      <PickerField label="Impacto" options={scale} value={[String(form.impact)]} onChange={(ids) => set("impact", Number(ids[0]) || 3)} />
      <Row>
        <Muted>Severidade:</Muted>
        <View>
          <Badge label={`${severity.label} (${form.probability * form.impact})`} color={severity.color} />
        </View>
      </Row>
      <PickerField
        label="Status"
        options={(Object.keys(RISK_STATUS_LABELS) as Risk["status"][]).map((s) => ({ id: s, name: RISK_STATUS_LABELS[s], color: RISK_STATUS_COLORS[s] }))}
        value={[form.status]}
        onChange={(ids) => set("status", (ids[0] as Risk["status"]) ?? "OPEN")}
      />
      <PickerField
        label="Responsável"
        options={workspace.project.members.map((m) => ({ id: m.userId, name: m.name }))}
        value={form.ownerId ? [form.ownerId] : []}
        onChange={(ids) => set("ownerId", ids[0] ?? "")}
        placeholder="Sem responsável"
        clearable
      />
      <TextField label="Plano de resposta / mitigação" value={form.mitigationPlan} onChangeText={(t) => set("mitigationPlan", t)} multiline />
      <DateField label="Revisar até" value={form.dueDate} onChange={(v) => set("dueDate", v)} />
    </SheetModal>
  )
}
