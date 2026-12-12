/** Projetos: the web /projects list (search, status, "meus projetos"), read-only on the phone. */
import { Ionicons } from "@expo/vector-icons"
import { router } from "expo-router"
import { memo, useEffect, useMemo, useState } from "react"
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"

import { errorMessage } from "@/api/client"
import { useProjects } from "@/api/hooks"
import type { ProjectSummary } from "@/api/types"
import { Badge, Card, Chip, EmptyState, ErrorState, Muted, ProgressBar, Row, SkeletonList } from "@/components/ui"
import { formatDate, formatHours } from "@/lib/format"
import { PROJECT_STATUSES, healthColor, healthLabel, projectStatusColor, projectStatusLabel } from "@/lib/labels"
import { font, radius, spacing, useTheme } from "@/theme/theme"

export default function ProjectsScreen() {
  const { colors } = useTheme()
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [status, setStatus] = useState<string | undefined>()
  const [mine, setMine] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 350)
    return () => clearTimeout(timer)
  }, [search])

  const query = useProjects({ search: debounced, status, mine })
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data])
  const total = query.data?.pages[0]?.meta.total

  const refresh = async () => {
    setRefreshing(true)
    try {
      await query.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <View style={[styles.search, { backgroundColor: colors.input, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Buscar por código, nome ou cliente"
          placeholderTextColor={colors.subtle}
          style={[font.body, { flex: 1, color: colors.text, paddingVertical: Platform.OS === "ios" ? 11 : 7 }]}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Buscar projetos"
        />
        {search ? (
          <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityLabel="Limpar busca">
            <Ionicons name="close-circle" size={18} color={colors.subtle} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        <Chip label="Meus projetos" icon="person" selected={mine} onPress={() => setMine((m) => !m)} />
        <Chip label="Todos" selected={!status} onPress={() => setStatus(undefined)} />
        {PROJECT_STATUSES.map((s) => (
          <Chip
            key={s}
            label={projectStatusLabel(s)}
            color={projectStatusColor(s)}
            selected={status === s}
            onPress={() => setStatus(status === s ? undefined : s)}
          />
        ))}
      </ScrollView>
      {total !== undefined ? <Muted>{total === 1 ? "1 projeto" : `${total} projetos`}</Muted> : null}
    </View>
  )

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.background }}
      data={query.isPending ? [] : items}
      keyExtractor={(p) => p.id}
      renderItem={({ item }) => <ProjectCard project={item} />}
      ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
      ListHeaderComponent={header}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage()
      }}
      onEndReachedThreshold={0.4}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
      ListEmptyComponent={
        query.isPending ? (
          <SkeletonList count={4} height={130} />
        ) : query.isError ? (
          <ErrorState
            message={errorMessage(query.error)}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        ) : (
          <EmptyState
            icon="briefcase-outline"
            title="Nenhum projeto encontrado"
            message={
              search || status || mine
                ? "Ajuste a busca ou os filtros."
                : "Os projetos cadastrados no sistema aparecem aqui."
            }
          />
        )
      }
      ListFooterComponent={
        query.isFetchingNextPage ? (
          <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.primary} />
        ) : undefined
      }
    />
  )
}

const ProjectCard = memo(function ProjectCard({ project: p }: { project: ProjectSummary }) {
  const { colors } = useTheme()
  const hoursPercent = p.budgetHours ? Math.round((p.loggedHours / p.budgetHours) * 100) : null
  return (
    <Card accent={p.color} onPress={() => router.push({ pathname: "/projects/[id]", params: { id: p.id } })}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }} gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <Muted style={{ fontWeight: "700", color: p.color }}>{p.code}</Muted>
          <Text style={[font.heading, { color: colors.text }]} numberOfLines={2}>
            {p.name}
          </Text>
          {p.client ? <Muted numberOfLines={1}>{p.client.name}</Muted> : null}
        </View>
        {p.health ? <Badge label={healthLabel(p.health)} color={healthColor(p.health)} /> : null}
      </Row>
      <Row wrap gap={spacing.sm}>
        <Badge label={projectStatusLabel(p.status)} color={projectStatusColor(p.status)} />
        {p.isOverdue ? <Badge label="Atrasado" color={colors.error} icon="alert-circle" /> : null}
      </Row>
      <View style={{ gap: 6 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <Muted>Progresso</Muted>
          <Muted style={{ fontWeight: "700", color: colors.text }}>{Math.round(p.progress)}%</Muted>
        </Row>
        <ProgressBar value={p.progress} color={p.color} />
      </View>
      <Row style={{ justifyContent: "space-between" }} wrap gap={spacing.sm}>
        <Muted>
          {p.doneCount}/{p.taskCount} tarefas
        </Muted>
        <Muted>
          {formatHours(p.loggedHours)}
          {p.budgetHours ? ` de ${formatHours(p.budgetHours)} (${hoursPercent}%)` : ""}
        </Muted>
        {p.plannedEndDate ? <Muted>Até {formatDate(p.plannedEndDate)}</Muted> : null}
      </Row>
    </Card>
  )
})

const styles = StyleSheet.create({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
})
