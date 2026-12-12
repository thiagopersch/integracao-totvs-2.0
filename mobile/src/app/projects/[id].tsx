/** One project: progress, health and its reasons, hours vs budget, dates, team and phases. */
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Text, View } from "react-native"

import { ApiError, errorMessage } from "@/api/client"
import { useProject } from "@/api/hooks"
import {
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  ColorDot,
  EmptyState,
  ErrorState,
  InfoRow,
  Muted,
  ProgressBar,
  Row,
  Screen,
  SectionTitle,
  SkeletonList,
  StatCard,
} from "@/components/ui"
import { formatDate, formatHours } from "@/lib/format"
import {
  healthColor,
  healthLabel,
  projectStatusColor,
  projectStatusLabel,
  priorityLabel,
  usageColor,
} from "@/lib/labels"
import { font, spacing, useTheme } from "@/theme/theme"

const range = (start: string | null, end: string | null) =>
  start || end ? `${formatDate(start)} → ${formatDate(end)}` : "—"

export default function ProjectDetailScreen() {
  const { colors } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const query = useProject(id ?? "")
  const [refreshing, setRefreshing] = useState(false)
  const p = query.data?.project

  const refresh = async () => {
    setRefreshing(true)
    try {
      await query.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  if (query.isPending) {
    return (
      <Screen>
        <SkeletonList count={4} height={110} />
      </Screen>
    )
  }
  if (query.isError || !p) {
    const notFound = query.error instanceof ApiError && query.error.status === 404
    return (
      <Screen>
        {notFound ? (
          <EmptyState
            icon="search-outline"
            title="Projeto não encontrado"
            message="Ele pode ter sido excluído ou você não tem acesso."
            action={
              <Button
                title="Voltar"
                variant="secondary"
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/projects"))}
              />
            }
          />
        ) : (
          <ErrorState
            message={errorMessage(query.error)}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        )}
      </Screen>
    )
  }

  const hoursPercent = p.budgetHours ? Math.round((p.loggedHours / p.budgetHours) * 100) : null

  return (
    <>
      <Stack.Screen options={{ title: p.code }} />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <Card accent={p.color}>
          <Text style={[font.title, { color: colors.text, fontSize: 20 }]}>{p.name}</Text>
          {p.client ? (
            <Row gap={6}>
              <ColorDot color={p.client.color} />
              <Muted>{p.client.name}</Muted>
            </Row>
          ) : null}
          <Row wrap gap={spacing.sm}>
            <Badge label={projectStatusLabel(p.status)} color={projectStatusColor(p.status)} />
            {p.health ? <Badge label={`Saúde: ${healthLabel(p.health)}`} color={healthColor(p.health)} /> : null}
            <Badge label={`Prioridade ${priorityLabel(p.priority).toLowerCase()}`} color={colors.muted} icon="flag" />
            {p.isOverdue ? <Badge label="Atrasado" color={colors.error} icon="alert-circle" /> : null}
          </Row>
          <View style={{ gap: 6 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Muted>Progresso</Muted>
              <Muted style={{ fontWeight: "700", color: colors.text }}>{Math.round(p.progress)}%</Muted>
            </Row>
            <ProgressBar value={p.progress} color={p.color} />
          </View>
        </Card>

        {p.healthReasons.length ? (
          <Card>
            <SectionTitle>Por que a saúde está assim</SectionTitle>
            {p.healthReasons.map((reason) => (
              <Row key={reason} gap={spacing.sm} style={{ alignItems: "flex-start" }}>
                <Text style={{ color: p.health ? healthColor(p.health) : colors.muted, fontSize: 16, lineHeight: 20 }}>
                  •
                </Text>
                <Body style={{ flex: 1 }}>{reason}</Body>
              </Row>
            ))}
          </Card>
        ) : null}

        <Row gap={spacing.md}>
          <StatCard label="Tarefas abertas" value={String(p.openCount)} icon="list-outline" />
          <StatCard label="Concluídas" value={`${p.doneCount}/${p.taskCount}`} icon="checkmark-done-outline" />
        </Row>
        <Row gap={spacing.md}>
          <StatCard
            label="Atrasadas"
            value={String(p.overdueCount)}
            icon="alarm-outline"
            color={p.overdueCount ? colors.error : undefined}
          />
          <StatCard
            label="Bloqueadas"
            value={String(p.blockedCount)}
            icon="hand-left-outline"
            color={p.blockedCount ? colors.warning : undefined}
          />
        </Row>

        <Card>
          <SectionTitle>Horas</SectionTitle>
          <Row style={{ justifyContent: "space-between" }}>
            <Body>
              {formatHours(p.loggedHours)} lançadas{p.budgetHours ? ` de ${formatHours(p.budgetHours)}` : ""}
            </Body>
            {hoursPercent !== null ? (
              <Body style={{ fontWeight: "700", color: usageColor(hoursPercent) }}>{hoursPercent}%</Body>
            ) : null}
          </Row>
          {hoursPercent !== null ? (
            <ProgressBar value={Math.min(hoursPercent, 100)} color={usageColor(hoursPercent)} />
          ) : (
            <Muted>Projeto sem orçamento de horas.</Muted>
          )}
        </Card>

        <Card>
          <InfoRow icon="calendar-outline" label="Planejado">
            {range(p.plannedStartDate, p.plannedEndDate)}
          </InfoRow>
          <InfoRow icon="play-outline" label="Realizado">
            {range(p.actualStartDate, p.actualEndDate)}
          </InfoRow>
          <InfoRow icon="person-circle-outline" label="Gerente">
            {p.manager?.name ?? "—"}
          </InfoRow>
          {p.objective ? (
            <InfoRow icon="flag-outline" label="Objetivo">
              {p.objective}
            </InfoRow>
          ) : null}
          {p.description ? (
            <InfoRow icon="document-text-outline" label="Descrição">
              {p.description}
            </InfoRow>
          ) : null}
        </Card>

        {p.members.length ? (
          <Card>
            <SectionTitle>Equipe ({p.members.length})</SectionTitle>
            {p.members.map((m) => (
              <Row key={m.userId} gap={spacing.md}>
                <Avatar name={m.name} size={34} />
                <View style={{ flex: 1 }}>
                  <Body>{m.name}</Body>
                  {m.role ? <Muted>{m.role}</Muted> : null}
                </View>
              </Row>
            ))}
          </Card>
        ) : null}

        {p.phases.length ? (
          <Card>
            <SectionTitle>Fases</SectionTitle>
            {p.phases.map((phase) => (
              <View key={phase.id} style={{ flexDirection: "row", gap: spacing.md }}>
                <View style={{ width: 4, borderRadius: 2, backgroundColor: phase.color }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Body style={{ fontWeight: "600" }}>{phase.name}</Body>
                  <Muted>{range(phase.startDate, phase.endDate)}</Muted>
                  {phase.description ? <Muted>{phase.description}</Muted> : null}
                </View>
              </View>
            ))}
          </Card>
        ) : null}

        <Muted style={{ textAlign: "center", fontSize: 12 }}>
          Tarefas, quadro e cronograma completos ficam no sistema web.
        </Muted>
      </Screen>
    </>
  )
}
