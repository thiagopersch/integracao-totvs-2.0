/** Project workspace: header, views (overview, board, list, schedule, calendar, dashboard) and filters. */
import { useQueryClient } from "@tanstack/react-query"
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { ScrollView, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Badge, Button, Chip, EmptyState, ErrorState, Muted, ProgressBar, Row, Screen, Skeleton, SkeletonList } from "@/components/ui"
import { PROJECT_STATUSES, healthColor, healthLabel, priorityColor, priorityLabel, projectStatusColor, projectStatusLabel } from "@/lib/labels"
import { ActionSheet } from "@/modules/projects/action-sheet"
import { Calendar } from "@/modules/projects/calendar"
import { Dashboard } from "@/modules/projects/dashboard"
import { FilterBar, type TaskFilters } from "@/modules/projects/filters"
import { Kanban } from "@/modules/projects/kanban"
import { logHours } from "@/modules/projects/log-hours"
import { Overview } from "@/modules/projects/overview"
import { Schedule } from "@/modules/projects/schedule"
import { VIEW_LABELS, dateKey, hours } from "@/modules/projects/shared"
import { TaskList } from "@/modules/projects/task-list"
import { useTaskMenu } from "@/modules/projects/task-menu"
import type { TaskRow, Workspace, WorkspaceView } from "@/modules/projects/types"
import { font, spacing, useTheme } from "@/theme/theme"

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const query = useRpc<Workspace | null>("projects.workspace", [id])

  if (query.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Projeto" }} />
        <SkeletonList count={4} height={90} />
      </Screen>
    )
  }
  if (query.error || !query.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Projeto" }} />
        {query.error ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : (
          <EmptyState icon="folder-outline" title="Projeto não encontrado" message="Ele pode ter sido excluído ou você não tem acesso." />
        )}
      </Screen>
    )
  }
  return <ProjectWorkspace workspace={query.data} />
}

function ProjectWorkspace({ workspace }: { workspace: Workspace }) {
  const { colors } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { project, can, today } = workspace
  const views = project.settings.enabledViews
  const [picked, setView] = useState<WorkspaceView>(project.settings.defaultView)
  const view = views.includes(picked) ? picked : views[0]
  const [filters, setFilters] = useState<TaskFilters>({})
  const [refreshing, setRefreshing] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const setStatus = useRpcMutation("projects.setStatus", { invalidate: ["dashboard"] })
  const menu = useTaskMenu(workspace)
  const filtered = view !== "overview" && view !== "dashboard"
  // Overview, dashboard and their counts read every task; the other views read the filtered list.
  const tasks = useRpc<TaskRow[]>("projects.tasks", [project.id, filtered ? filters : {}], { placeholderData: (previous) => previous })

  const refresh = async () => {
    setRefreshing(true)
    await queryClient.refetchQueries({ queryKey: ["rpc", "projects"], type: "active" })
    setRefreshing(false)
  }

  const late = !!project.plannedEndDate && dateKey(project.plannedEndDate) < today && !["COMPLETED", "CANCELLED"].includes(project.status)

  return (
    <>
      <Stack.Screen options={{ title: project.code }} />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <View style={{ gap: spacing.sm }}>
          <Row style={{ alignItems: "flex-start" }}>
            <View style={{ width: 6, alignSelf: "stretch", borderRadius: 3, backgroundColor: project.color }} />
            <Text style={[font.title, { color: colors.text, flex: 1 }]}>{project.name}</Text>
          </Row>
          <Row wrap gap={6}>
            <Chip
              label={`${projectStatusLabel(project.status)}${can.updateProject ? " ▾" : ""}`}
              color={projectStatusColor(project.status)}
              onPress={can.updateProject ? () => setStatusOpen(true) : undefined}
            />
            {project.health ? (
              <View>
                <Badge label={healthLabel(project.health)} color={healthColor(project.health)} />
              </View>
            ) : null}
            <View>
              <Badge label={priorityLabel(project.priority)} color={priorityColor(project.priority)} />
            </View>
          </Row>
          {project.healthReasons?.length ? <Muted>{project.healthReasons.join(" · ")}</Muted> : null}
          <Muted>
            {project.client?.name ?? "Projeto interno"}
            {project.manager ? ` · Gerente: ${project.manager.name}` : ""}
          </Muted>
          {late ? <Muted style={{ color: colors.error, fontWeight: "700" }}>Prazo do projeto vencido</Muted> : null}
          <ProgressBar value={project.progress} color={project.color} />
          <Muted>
            {Math.round(project.progress)}% · {project.doneCount}/{project.taskCount} tarefas · {hours(project.loggedHours)}
            {project.budgetHours ? ` de ${hours(project.budgetHours)}` : ""} apontadas
          </Muted>
          <Row wrap>
            {can.createTask ? (
              <Button
                title="Nova tarefa"
                compact
                icon="add"
                onPress={() => router.push({ pathname: "/projects/task-form", params: { projectId: project.id } })}
              />
            ) : null}
            {can.createDemand && project.client ? (
              <Button title="Apontar horas" compact variant="secondary" icon="time-outline" onPress={() => logHours(project)} />
            ) : null}
            {can.updateProject ? (
              <Button
                title="Configurações"
                compact
                variant="secondary"
                icon="settings-outline"
                onPress={() => router.push({ pathname: "/projects/form", params: { id: project.id } })}
              />
            ) : null}
          </Row>
          {can.createDemand && !project.client ? <Muted>Defina o cliente do projeto para apontar horas.</Muted> : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {views.map((v) => (
            <Chip key={v} label={VIEW_LABELS[v]} selected={v === view} onPress={() => setView(v)} />
          ))}
        </ScrollView>

        {filtered ? <FilterBar workspace={workspace} kanban={view === "kanban"} filters={filters} onChange={setFilters} /> : null}

        {view === "dashboard" ? (
          <Dashboard workspace={workspace} />
        ) : tasks.error ? (
          <ErrorState message={errorMessage(tasks.error)} onRetry={() => void tasks.refetch()} retrying={tasks.isFetching} />
        ) : !tasks.data ? (
          <Skeleton height={220} />
        ) : view === "overview" ? (
          <Overview workspace={workspace} tasks={tasks.data} />
        ) : view === "kanban" ? (
          <Kanban workspace={workspace} tasks={tasks.data} filters={filters} onMenu={menu.open} />
        ) : view === "list" ? (
          <TaskList workspace={workspace} tasks={tasks.data} onMenu={menu.open} />
        ) : view === "gantt" ? (
          <Schedule workspace={workspace} tasks={tasks.data} />
        ) : (
          <Calendar workspace={workspace} tasks={tasks.data} />
        )}
      </Screen>
      {menu.element}
      <ActionSheet
        visible={statusOpen}
        title="Alterar status"
        onClose={() => setStatusOpen(false)}
        actions={PROJECT_STATUSES.map((status) => ({
          label: projectStatusLabel(status),
          color: projectStatusColor(status),
          selected: status === project.status,
          onPress: () => {
            if (status === project.status) return
            setStatus.mutate([project.id, status], {
              onSuccess: () => toast(`Projeto ${project.code} → ${projectStatusLabel(status)}`),
              onError: (err) => toast(errorMessage(err), "error"),
            })
          },
        }))}
      />
    </>
  )
}
