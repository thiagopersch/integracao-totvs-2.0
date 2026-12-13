/** Indicadores: the web's project dashboard — KPIs, burndown/burnup, stages, workload and deadlines. */
import { router } from "expo-router"
import { Pressable, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc } from "@/api/rpc"
import { InsightChart, KpiCard, KpiGrid, brl, hoursLabel } from "@/components/charts"
import { Badge, Card, ErrorState, Muted, ProgressBar, SectionTitle, SkeletonList } from "@/components/ui"
import { formatDate, formatNumber } from "@/lib/format"
import { priorityColor, priorityLabel, usageColor } from "@/lib/labels"
import { font, spacing, useTheme } from "@/theme/theme"

import { dateKey, taskKey } from "./shared"
import type { Workspace } from "./types"

export type DashboardData = {
  kpis: {
    progress: number
    expectedProgress: number | null
    total: number
    done: number
    open: number
    overdue: number
    blocked: number
    milestonesTotal: number
    milestonesDone: number
    loggedHours: number
    estimateHours: number
    budgetHours: number | null
    cost: number
    costCoveredHours: number
    budgetAmount: number | null
  }
  stageCounts: { id: string; name: string; color: string; count: number }[]
  burn: { unit: "hours" | "tasks"; points: { date: string; ideal: number; remaining: number | null; scope: number | null; completed: number | null }[] }
  workload: { name: string; open: number; openEstimateHours: number; loggedHours: number }[]
  hoursByWeek: { week: string; hours: number }[]
  upcoming: {
    id: string
    number: number
    title: string
    dueDate: string
    priority: string
    stageId: string | null
    overdue: boolean
    assignee: string | null
  }[]
  usage: {
    usedHours: number
    contractedHours: number
    percent: number
    demandHours: number
    projectHours: number
  } | null
}

export function Dashboard({ workspace }: { workspace: Workspace }) {
  const { colors } = useTheme()
  const { project } = workspace
  const query = useRpc<DashboardData>("projects.dashboard", [project.id])
  if (query.isPending) return <SkeletonList count={4} height={90} />
  const data = query.data
  if (query.error || !data) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />

  const { kpis, burn, usage } = data
  const gap = kpis.expectedProgress !== null ? kpis.expectedProgress - kpis.progress : null
  const inUnit = (v: number) => (burn.unit === "hours" ? hoursLabel(v) : `${formatNumber(v)} tarefa(s)`)
  const short = (date: string) => formatDate(date).slice(0, 5)
  const points = burn.points.map((p) => ({ ...p, name: short(p.date) }))
  const chart = { kind: "line" as const, allowedKinds: ["line" as const], data: points, valueFormatter: inUnit }

  return (
    <View style={{ gap: spacing.md }}>
      <KpiGrid>
        <KpiCard
          title="Progresso"
          value={`${Math.round(kpis.progress)}%`}
          tone={gap !== null && gap > 10 ? (gap > 25 ? "bad" : "warn") : "neutral"}
          hint={
            kpis.expectedProgress !== null
              ? `Planejado para hoje: ${kpis.expectedProgress}%${gap !== null && gap > 0 ? ` (${Math.round(gap)} p.p. abaixo)` : ""}`
              : "Sem prazo planejado"
          }
        />
        <KpiCard title="Tarefas concluídas" value={`${kpis.done}/${kpis.total}`} hint={`${kpis.open} em aberto`} />
        <KpiCard
          title="Atrasadas"
          value={kpis.overdue}
          tone={kpis.overdue > 0 ? "bad" : "neutral"}
          hint={kpis.blocked > 0 ? `${kpis.blocked} bloqueada(s)` : "Nenhuma bloqueada"}
        />
        <KpiCard
          title="Marcos"
          value={`${kpis.milestonesDone}/${kpis.milestonesTotal}`}
          hint={kpis.milestonesTotal ? "entregas-chave concluídas" : "Nenhum marco definido"}
        />
        <KpiCard
          title="Horas apontadas"
          value={hoursLabel(kpis.loggedHours)}
          tone={kpis.budgetHours && kpis.loggedHours > kpis.budgetHours ? "bad" : "neutral"}
          hint={`${kpis.budgetHours ? `Orçamento: ${hoursLabel(kpis.budgetHours)}` : "Sem orçamento de horas"}${
            kpis.estimateHours ? ` · Estimado: ${hoursLabel(kpis.estimateHours)}` : ""
          }`}
        />
        <KpiCard
          title="Custo realizado"
          value={brl(kpis.cost)}
          tone={kpis.budgetAmount && kpis.cost > kpis.budgetAmount ? "bad" : "neutral"}
          hint={`${kpis.budgetAmount ? `Orçamento: ${brl(kpis.budgetAmount)}` : "Sem orçamento financeiro"}${
            kpis.costCoveredHours < kpis.loggedHours ? ` · ${hoursLabel(kpis.loggedHours - kpis.costCoveredHours)} sem valor/hora` : ""
          }`}
        />
      </KpiGrid>

      {usage ? (
        <Card>
          <SectionTitle>Contrato do cliente (mês)</SectionTitle>
          <Muted>
            {hoursLabel(usage.usedHours)} de {hoursLabel(usage.contractedHours)} ({Math.round(usage.percent)}%)
          </Muted>
          <ProgressBar value={usage.percent} color={usageColor(usage.percent)} />
          <Muted>
            Avulsas: {hoursLabel(usage.demandHours)} · Projetos: {hoursLabel(usage.projectHours)}
          </Muted>
        </Card>
      ) : null}

      <InsightChart title="Burndown — escopo restante" {...chart} series={[{ key: "remaining", name: "Restante" }, { key: "ideal", name: "Ideal", color: "#94a3b8" }]} />
      <InsightChart title="Burnup — concluído x escopo" {...chart} series={[{ key: "completed", name: "Concluído", color: "#22c55e" }, { key: "scope", name: "Escopo", color: "#94a3b8" }]} />
      <Muted>
        Medido em {burn.unit === "hours" ? "horas estimadas" : "quantidade de tarefas (sem estimativas)"}, considerando tarefas-folha.
      </Muted>
      <InsightChart title="Tarefas por etapa" data={data.stageCounts} colorKey="color" kind="bar-h" series={[{ key: "count", name: "Tarefas" }]} />
      <InsightChart
        title="Carga por responsável"
        data={data.workload}
        kind="bar-h"
        allowedKinds={["bar-h"]}
        series={[
          { key: "open", name: "Em aberto" },
          { key: "openEstimateHours", name: "Estimado (h)" },
          { key: "loggedHours", name: "Apontado (h)" },
        ]}
      />
      <InsightChart
        title="Horas apontadas por semana (12 semanas)"
        data={data.hoursByWeek.map((w) => ({ name: short(w.week), hours: w.hours }))}
        series={[{ key: "hours", name: "Horas" }]}
        valueFormatter={hoursLabel}
      />

      <Card>
        <SectionTitle>Próximos prazos e atrasos (14 dias, por prioridade)</SectionTitle>
        {!data.upcoming.length ? <Muted>Nada vencendo nos próximos 14 dias.</Muted> : null}
        {data.upcoming.map((task) => (
          <Pressable
            key={task.id}
            style={{ gap: 2 }}
            onPress={() => router.push({ pathname: "/projects/task", params: { projectId: project.id, id: task.id } })}
          >
            <Text style={[font.body, { color: colors.text }]}>{task.title}</Text>
            <Muted style={task.overdue ? { color: colors.error, fontSize: 12 } : { fontSize: 12 }}>
              {taskKey(project.code, task.number)} · {formatDate(dateKey(task.dueDate))} · {task.assignee ?? "Sem responsável"}
            </Muted>
            <View style={{ flexDirection: "row" }}>
              <Badge label={priorityLabel(task.priority)} color={priorityColor(task.priority)} />
            </View>
          </Pressable>
        ))}
      </Card>
    </View>
  )
}
