/** Projetos tab and the project KPIs of Visão Geral (web project-dashboard-tab.tsx). */
import { router } from "expo-router"
import { Text, View } from "react-native"

import { useRpc } from "@/api/rpc"
import { InsightChart, KpiCard, KpiGrid, colored, hoursLabel, type ChartRow } from "@/components/charts"
import { Badge, Card, ColorDot, Muted, ProgressBar, Row } from "@/components/ui"
import { formatDate } from "@/lib/format"
import { healthColor, healthLabel } from "@/lib/labels"
import { TabBody } from "@/modules/clients/tabs"
import { font, spacing, useTheme } from "@/theme/theme"

import { Heading, VALUE, type Named, type TabProps } from "./shared"

type Kpis = {
  activeProjects: number
  totalProjects: number
  atRiskProjects: number
  openTasks: number
  blockedTasks: number
  overdueProjects: number
  overdueTasks: number
  dueSoonTasks: number
  myOpenTasks: number
  myDueSoonTasks: number
  loggedHours: number
  budgetHours: number
}

type Task = {
  id: string
  number: number
  title: string
  dueDate: string | null
  assignee: { name: string } | null
  project: { id: string; code: string; name: string; color: string }
  stage: { name: string; color: string } | null
}

type Portfolio = {
  kpis: Kpis
  attentionProjects: {
    id: string
    code: string
    name: string
    color: string
    health: string | null
    progress: number
    plannedEndDate: string | null
    taskCount: number
    doneCount: number
    overdueCount: number
    client: { name: string } | null
    manager: { name: string } | null
  }[]
  dueProjects: { id: string; code: string; name: string; color: string; plannedEndDate: string; overdue: boolean }[]
  myTasks: Task[]
  dueTasks: Task[]
  charts: {
    projectsByStatus: Named[]
    projectsByHealth: Named[]
    tasksByPriority: Named[]
    tasksByAssignee: Named[]
    hoursByProject: ChartRow[]
  }
}

export const usePortfolio = (enabled: boolean) =>
  useRpc<Portfolio>("dashboard.projects", [], { enabled, staleTime: 60_000 })

const openProject = (id: string) => router.push({ pathname: "/projects/[id]", params: { id } })

export function ProjectKpis({ kpis }: { kpis: Kpis }) {
  return (
    <KpiGrid>
      <KpiCard
        title="Projetos Ativos"
        value={kpis.activeProjects}
        hint={
          kpis.atRiskProjects > 0
            ? `${kpis.atRiskProjects} em atenção ou crítico`
            : `Total: ${kpis.totalProjects} · todos no prazo`
        }
        tone={kpis.atRiskProjects > 0 ? "warn" : "neutral"}
      />
      <KpiCard
        title="Tarefas Abertas"
        value={kpis.openTasks}
        hint={kpis.blockedTasks > 0 ? `${kpis.blockedTasks} bloqueada(s)` : "Nenhuma bloqueada"}
      />
      <KpiCard
        title="Tarefas Atrasadas"
        value={kpis.overdueTasks}
        hint={`${kpis.dueSoonTasks} vencem em 7 dias · ${kpis.overdueProjects} projeto(s) com prazo vencido`}
        tone={kpis.overdueTasks > 0 || kpis.overdueProjects > 0 ? "bad" : "neutral"}
      />
      <KpiCard
        title="Minhas Tarefas"
        value={kpis.myOpenTasks}
        hint={
          kpis.myDueSoonTasks > 0
            ? `${kpis.myDueSoonTasks} atrasada(s) ou vencendo em 7 dias`
            : "Nada vencendo esta semana"
        }
      />
    </KpiGrid>
  )
}

export function ProjectsTab({ data }: TabProps) {
  const query = usePortfolio(true)
  return <TabBody query={query}>{(portfolio) => <Content portfolio={portfolio} today={data.today} />}</TabBody>
}

function Content({ portfolio, today }: { portfolio: Portfolio; today: string }) {
  const { colors } = useTheme()
  const { kpis, charts } = portfolio

  const taskRow = (task: Task, showAssignee?: boolean) => {
    const late = !!task.dueDate && task.dueDate.slice(0, 10) < today
    return (
      <Card key={task.id} onPress={() => openProject(task.project.id)}>
        <Text style={[font.body, { color: colors.text, fontWeight: "600" }]} numberOfLines={2}>
          {task.title}
        </Text>
        <Muted numberOfLines={1}>
          {task.project.code}-{task.number} · {task.project.name}
          {task.stage ? ` · ${task.stage.name}` : ""}
          {showAssignee && task.assignee ? ` · ${task.assignee.name}` : ""}
        </Muted>
        {task.dueDate ? (
          <Muted style={late ? { color: colors.error } : undefined}>Prazo {formatDate(task.dueDate)}</Muted>
        ) : null}
      </Card>
    )
  }

  return (
    <View style={{ gap: spacing.md }}>
      <ProjectKpis kpis={kpis} />

      <Heading title="Projetos em atenção" hint="Projetos ativos, dos mais críticos para os saudáveis" />
      {portfolio.attentionProjects.length === 0 ? <Muted>Nenhum projeto ativo</Muted> : null}
      {portfolio.attentionProjects.map((p) => (
        <Card key={p.id} accent={p.color} onPress={() => openProject(p.id)}>
          <Row gap={spacing.sm}>
            <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={2}>
              {p.code} - {p.name}
            </Text>
            {p.health ? <Badge label={healthLabel(p.health)} color={healthColor(p.health)} /> : null}
          </Row>
          <ProgressBar value={p.progress} color={p.color} />
          <Muted>
            {p.progress}% · {p.doneCount}/{p.taskCount} tarefas
            {p.overdueCount > 0 ? ` · ${p.overdueCount} atrasada(s)` : ""}
          </Muted>
          <Muted numberOfLines={1}>
            {[p.client?.name, p.plannedEndDate ? formatDate(p.plannedEndDate) : null, p.manager?.name]
              .filter(Boolean)
              .join(" · ")}
          </Muted>
        </Card>
      ))}

      <Heading title="Minhas tarefas" />
      {portfolio.myTasks.length === 0 ? <Muted>Nenhuma tarefa aberta atribuída a você</Muted> : null}
      {portfolio.myTasks.map((task) => taskRow(task))}

      <Heading title="Prazos: atrasados e próximos 7 dias" />
      {portfolio.dueTasks.length === 0 && portfolio.dueProjects.length === 0 ? (
        <Muted>Nenhum prazo vencido ou próximo</Muted>
      ) : null}
      {portfolio.dueProjects.map((p) => (
        <Card key={p.id} onPress={() => openProject(p.id)}>
          <Row gap={spacing.sm}>
            <ColorDot color={p.color} />
            <Text style={[font.body, { color: colors.text, flex: 1 }]} numberOfLines={1}>
              {p.code} - {p.name}
            </Text>
          </Row>
          <Muted style={p.overdue ? { color: colors.error } : undefined}>
            Prazo do projeto · {p.overdue ? "Vencido em " : "Vence em "}
            {formatDate(p.plannedEndDate)}
          </Muted>
        </Card>
      ))}
      {portfolio.dueTasks.map((task) => taskRow(task, true))}

      <InsightChart
        title="Projetos por Status"
        data={colored(charts.projectsByStatus)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhum projeto cadastrado"
      />
      <InsightChart
        title="Saúde dos Projetos Ativos"
        data={colored(charts.projectsByHealth)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhum projeto ativo"
      />
      <InsightChart
        title="Tarefas Abertas por Prioridade"
        data={colored(charts.tasksByPriority)}
        series={VALUE}
        colorKey="color"
        kind="donut"
        emptyMessage="Nenhuma tarefa aberta"
      />
      <Muted>
        Horas por projeto somam só as demandas vinculadas a um projeto ativo, de todo o período. Demandas lançadas no
        contrato sem projeto não entram.
      </Muted>
      <InsightChart
        title="Tarefas Abertas por Responsável"
        data={charts.tasksByAssignee}
        series={[{ key: "value", name: "Tarefas abertas", color: "cat-1" }]}
        kind="bar-h"
        emptyMessage="Nenhuma tarefa aberta"
      />
      <InsightChart
        title={`Horas por Projeto — ${hoursLabel(kpis.loggedHours)} em demandas vinculadas${kpis.budgetHours ? ` de ${hoursLabel(kpis.budgetHours)} orçadas` : ""}`}
        data={charts.hoursByProject}
        series={[
          { key: "apontadas", name: "Horas apontadas", color: "cat-2" },
          { key: "orcamento", name: "Orçamento (horas)", color: "cat-1" },
        ]}
        kind="bar-h"
        valueFormatter={hoursLabel}
        emptyMessage="Nenhuma hora apontada em projetos ativos"
      />
    </View>
  )
}
