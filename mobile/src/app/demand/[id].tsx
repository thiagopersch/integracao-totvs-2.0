/** One demand: every field of the web detail, with edit / duplicate / delete (series aware). */
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { View } from "react-native"

import { ApiError, errorMessage } from "@/api/client"
import { useDeleteDemand, useDemand, useDuplicateDemand } from "@/api/hooks"
import type { Named, SeriesScope } from "@/api/types"
import { useToast } from "@/components/toast"
import { DeleteDemandsSheet } from "@/modules/demands/delete-sheet"
import {
  Badge,
  Body,
  Button,
  Card,
  Chip,
  ColorDot,
  EmptyState,
  ErrorState,
  IconButton,
  InfoRow,
  Muted,
  Row,
  Screen,
  SkeletonList,
  Title,
} from "@/components/ui"
import { formatDateLong, formatDateTime, formatMinutes } from "@/lib/format"
import { describeRecurrence } from "@/lib/recurrence"
import { priorityColor, priorityLabel, statusColor, statusLabel } from "@/lib/labels"
import { spacing, useTheme } from "@/theme/theme"

function NamedList({ items }: { items: Named[] }) {
  if (!items.length) return <Muted>—</Muted>
  return (
    <Row wrap gap={6} style={{ marginTop: 2 }}>
      {items.map((i) => (
        <Chip key={i.id} label={i.name} color={i.color} />
      ))}
    </Row>
  )
}

export default function DemandDetailScreen() {
  const { colors } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const toast = useToast()
  const query = useDemand(id ?? "")
  const remove = useDeleteDemand()
  const duplicate = useDuplicateDemand()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const demand = query.data?.demand
  const can = query.data?.can

  const edit = () => {
    if (demand) router.push({ pathname: "/demand/form", params: { id: demand.id } })
  }

  const doDelete = (scope: SeriesScope) => {
    if (!demand) return
    remove.mutate(
      { id: demand.id, scope },
      {
        onSuccess: (result) => {
          toast(result.deletedCount > 1 ? `${result.deletedCount} demandas excluídas` : "Demanda excluída")
          if (router.canGoBack()) router.back()
          else router.replace("/demands")
        },
        onError: (error) => toast(errorMessage(error), "error"),
      }
    )
  }

  // Same dialog as the web table: the links that go with the demand and, in a series, which ones.
  const confirmDelete = () => setDeleteOpen(true)

  const doDuplicate = () => {
    if (!demand) return
    duplicate.mutate(demand.id, {
      onSuccess: (result) => {
        toast("Demanda duplicada")
        if (result.demand) router.replace({ pathname: "/demand/[id]", params: { id: result.demand.id } })
      },
      onError: (error) => toast(errorMessage(error), "error"),
    })
  }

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

  if (query.isError || !demand) {
    const notFound = query.error instanceof ApiError && query.error.status === 404
    return (
      <Screen>
        {notFound ? (
          <EmptyState
            icon="search-outline"
            title="Demanda não encontrada"
            message="Ela pode ter sido excluída ou você não tem acesso."
            action={
              <Button
                title="Voltar"
                variant="secondary"
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/demands"))}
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

  const time =
    demand.startTime && demand.endTime
      ? `${demand.startTime} às ${demand.endTime}${demand.endDate ? " (dia seguinte)" : ""}`
      : "—"
  const busy = remove.isPending || duplicate.isPending

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: can?.update
            ? () => <IconButton icon="create-outline" label="Editar" color={colors.primary} onPress={edit} />
            : undefined,
        }}
      />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <Card>
          <Title style={{ fontSize: 20 }}>{demand.name}</Title>
          <Row wrap gap={spacing.sm}>
            <Badge label={statusLabel(demand.status)} color={statusColor(demand.status)} />
            <Badge label={priorityLabel(demand.priority)} color={priorityColor(demand.priority)} icon="flag" />
            {demand.recurrence ? <Badge label="Repete" color={colors.info} icon="repeat" /> : null}
          </Row>
          <InfoRow icon="calendar-outline" label="Data">
            {formatDateLong(demand.date)}
          </InfoRow>
          <InfoRow icon="time-outline" label="Horário">
            <Row gap={spacing.sm}>
              <Body>{time}</Body>
              <Body style={{ color: colors.primary, fontWeight: "700" }}>{formatMinutes(demand.durationMinutes)}</Body>
            </Row>
          </InfoRow>
          {demand.recurrence ? (
            <InfoRow icon="repeat" label="Repetição">
              {describeRecurrence(demand.recurrence)}
            </InfoRow>
          ) : null}
        </Card>

        <Card>
          <InfoRow icon="business-outline" label="Cliente">
            <Row gap={6}>
              <ColorDot color={demand.client.color} />
              <Body>{demand.client.name}</Body>
            </Row>
          </InfoRow>
          {demand.branch ? (
            <InfoRow icon="git-network-outline" label="Filial">
              <Body>{demand.branch.name}</Body>
            </InfoRow>
          ) : null}
          {demand.project ? (
            <InfoRow icon="briefcase-outline" label="Projeto">
              <Body>
                {demand.project.code} · {demand.project.name}
                {demand.projectTask ? `\nTarefa #${demand.projectTask.number} · ${demand.projectTask.title}` : ""}
              </Body>
            </InfoRow>
          ) : null}
          <InfoRow icon="people-outline" label="Analistas">
            <NamedList items={demand.analysts} />
          </InfoRow>
          <InfoRow icon="git-branch-outline" label="Setores">
            <NamedList items={demand.departments} />
          </InfoRow>
          <InfoRow icon="person-outline" label="Solicitantes">
            <NamedList items={demand.requesters} />
          </InfoRow>
          <InfoRow icon="pricetags-outline" label="Tipos de demanda">
            <NamedList items={demand.demandTypes} />
          </InfoRow>
          {demand.tags.length ? (
            <InfoRow icon="bookmark-outline" label="Tags">
              <NamedList items={demand.tags} />
            </InfoRow>
          ) : null}
        </Card>

        <Card>
          <InfoRow icon="document-text-outline" label="Descrição">
            {demand.description || "—"}
          </InfoRow>
          {demand.notes ? (
            <InfoRow icon="chatbox-ellipses-outline" label="Observações">
              {demand.notes}
            </InfoRow>
          ) : null}
        </Card>

        <View style={{ gap: spacing.sm }}>
          {can?.update ? <Button title="Editar" icon="create-outline" onPress={edit} disabled={busy} /> : null}
          {can?.duplicate ? (
            <Button
              title="Duplicar"
              icon="copy-outline"
              variant="secondary"
              onPress={doDuplicate}
              loading={duplicate.isPending}
              disabled={busy}
            />
          ) : null}
          {can?.delete ? (
            <Button
              title="Excluir"
              icon="trash-outline"
              variant="danger"
              onPress={confirmDelete}
              loading={remove.isPending}
              disabled={busy}
            />
          ) : null}
        </View>

        <Muted style={{ textAlign: "center", fontSize: 12 }}>
          Criada em {formatDateTime(demand.createdAt)} · atualizada em {formatDateTime(demand.updatedAt)}
        </Muted>
      </Screen>
      <DeleteDemandsSheet
        visible={deleteOpen}
        ids={[demand.id]}
        recurring={!!demand.recurrence}
        loading={remove.isPending}
        onClose={() => setDeleteOpen(false)}
        onConfirm={(scope) => {
          setDeleteOpen(false)
          doDelete(scope)
        }}
      />
    </>
  )
}
