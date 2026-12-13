/**
 * Gestão de Projetos (web /operations/projects): the portfolio with search, sorting, the same
 * filters, row actions (open, status, settings, delete) and bulk delete.
 */
import { Ionicons } from "@expo/vector-icons"
import { router } from "expo-router"
import { memo, useEffect, useMemo, useState } from "react"
import {
  ActivityIndicator,
  Alert,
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
import { useRpc, useRpcList, useRpcMutation } from "@/api/rpc"
import { PickerField, type PickerOption } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Fab,
  IconButton,
  Muted,
  ProgressBar,
  Row,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { formatDate } from "@/lib/format"
import {
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  PROJECT_HEALTHS,
  PROJECT_STATUSES,
  healthColor,
  healthLabel,
  priorityColor,
  priorityLabel,
  projectStatusColor,
  projectStatusLabel,
} from "@/lib/labels"
import { ActionSheet, type Action } from "@/modules/projects/action-sheet"
import { FILTERABLE_TYPES, filterOptions, formatFieldValue } from "@/modules/projects/fields"
import { hours, priorityOptions } from "@/modules/projects/shared"
import type { ProjectOptions, ProjectRow } from "@/modules/projects/types"
import { font, radius, spacing, useTheme } from "@/theme/theme"

/** The web table's sortable columns. */
const SORTS = [
  ["updatedAt", "Atualização"],
  ["code", "Código"],
  ["name", "Projeto"],
  ["clientName", "Cliente"],
  ["managerName", "Gerente"],
  ["status", "Status"],
  ["health", "Saúde"],
  ["priority", "Prioridade"],
  ["plannedEndDate", "Término"],
  ["progress", "Progresso"],
  ["loggedHours", "Horas"],
  ["overdueCount", "Tarefas"],
] as const

type Filters = Record<string, string>

export default function ProjectsScreen() {
  const { colors } = useTheme()
  const toast = useToast()
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [sort, setSort] = useState<{ field: string; direction: "asc" | "desc" }>({ field: "updatedAt", direction: "desc" })
  const [filters, setFilters] = useState<Filters>({})
  const [draft, setDraft] = useState<Filters | null>(null)
  const [menu, setMenu] = useState<{ project: ProjectRow; page: "main" | "status" } | null>(null)
  /** null = not selecting. */
  const [selection, setSelection] = useState<string[] | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 350)
    return () => clearTimeout(timer)
  }, [search])

  const options = useRpc<ProjectOptions>("projects.options")
  const can = options.data?.can
  const query = useRpcList<ProjectRow>("projects.list", { search: debounced, sort, filters })
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data])
  const total = query.data?.pages[0]?.meta.total
  const setStatus = useRpcMutation("projects.setStatus", { invalidate: ["dashboard"] })
  const remove = useRpcMutation("projects.delete", { invalidate: ["dashboard"] })
  const bulkDelete = useRpcMutation<{ deletedCount: number; blocked: { id: string; reasons: string }[] }>(
    "projects.bulkDelete",
    { invalidate: ["dashboard"] }
  )

  const defs = options.data?.defs ?? []
  const listDefs = defs.filter((d) => d.showInList)
  const sorts: (readonly [string, string])[] = [...SORTS, ...listDefs.map((d) => [`cf_${d.id}`, d.label] as const)]
  const activeFilters = Object.keys(filters).length
  const selecting = selection !== null
  const fail = (err: unknown) => toast(errorMessage(err), "error")

  const toggle = (id: string) =>
    setSelection((ids) => (ids?.includes(id) ? ids.filter((x) => x !== id) : [...(ids ?? []), id]))

  const confirmDelete = (p: ProjectRow) =>
    Alert.alert(
      "Excluir Projeto",
      "Excluir este projeto e todas as suas tarefas? Projetos com horas apontadas não podem ser excluídos.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () => remove.mutate([p.id], { onSuccess: () => toast("Projeto excluído com sucesso"), onError: fail }),
        },
      ]
    )

  const confirmBulkDelete = () =>
    Alert.alert(
      "Excluir projetos",
      `Excluir ${selection?.length ?? 0} projeto(s) com suas tarefas? Projetos com horas apontadas não podem ser excluídos.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () =>
            bulkDelete.mutate([selection ?? []], {
              onSuccess: (result) => {
                toast(`${result.deletedCount} projeto(s) excluído(s)`)
                if (result.blocked?.length) Alert.alert("Não excluídos", result.blocked.map((b) => b.reasons).join("\n"))
                setSelection(null)
              },
              onError: fail,
            }),
        },
      ]
    )

  const open = (id: string) => router.push({ pathname: "/projects/[id]", params: { id } })
  const settings = (id: string) => router.push({ pathname: "/projects/form", params: { id } })

  const menuActions = (p: ProjectRow, page: "main" | "status"): Action[] => {
    if (page === "status") {
      return PROJECT_STATUSES.filter((s) => s !== p.status).map((s) => ({
        label: projectStatusLabel(s),
        color: projectStatusColor(s),
        onPress: () =>
          setStatus.mutate([p.id, s], {
            onSuccess: () => toast(`Projeto ${p.code} → ${projectStatusLabel(s)}`),
            onError: fail,
          }),
      }))
    }
    const actions: Action[] = [{ label: "Abrir projeto", icon: "folder-open-outline", onPress: () => open(p.id) }]
    if (can?.update) {
      actions.push(
        { label: "Alterar status", icon: "sync-outline", keepOpen: true, onPress: () => setMenu({ project: p, page: "status" }) },
        { label: "Configurações", icon: "settings-outline", onPress: () => settings(p.id) }
      )
    }
    if (can?.delete) actions.push({ label: "Excluir", icon: "trash-outline", destructive: true, onPress: () => confirmDelete(p) })
    return actions
  }

  const refresh = async () => {
    setRefreshing(true)
    try {
      await Promise.all([query.refetch(), options.refetch()])
    } finally {
      setRefreshing(false)
    }
  }

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <Row gap={spacing.sm}>
        <View style={[styles.search, { flex: 1, backgroundColor: colors.input, borderColor: colors.border }]}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar por nome, código ou patrocinador"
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
        <IconButton icon="options-outline" label="Filtros" badge={activeFilters > 0} onPress={() => setDraft(filters)} />
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {sorts.map(([field, label]) => {
          const active = sort.field === field
          return (
            <Chip
              key={field}
              label={active ? `${label} ${sort.direction === "asc" ? "↑" : "↓"}` : label}
              selected={active}
              onPress={() => setSort({ field, direction: active && sort.direction === "desc" ? "asc" : "desc" })}
            />
          )
        })}
      </ScrollView>
      {total !== undefined ? (
        <Muted>
          {total === 1 ? "1 projeto" : `${total} projetos`}
          {can?.delete && !selecting && total > 0 ? " · segure para selecionar" : ""}
        </Muted>
      ) : null}
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={query.isPending ? [] : items}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (
          <ProjectCard
            project={item}
            users={options.data?.users ?? []}
            defs={listDefs}
            selected={selection?.includes(item.id)}
            onPress={() => (selecting ? toggle(item.id) : open(item.id))}
            onLongPress={can?.delete ? () => toggle(item.id) : undefined}
            onMenu={selecting ? undefined : () => setMenu({ project: item, page: "main" })}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 110 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage()
        }}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />
        }
        ListEmptyComponent={
          query.isPending ? (
            <SkeletonList count={4} height={130} />
          ) : query.isError ? (
            <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isFetching} />
          ) : (
            <EmptyState icon="briefcase-outline" title="Nenhum projeto encontrado." />
          )
        }
        ListFooterComponent={
          query.isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.primary} /> : undefined
        }
      />

      {selecting ? (
        <View style={[styles.footer, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Button title="Cancelar" variant="ghost" compact onPress={() => setSelection(null)} />
          <Button title="Selecionar todos" variant="secondary" compact onPress={() => setSelection(items.map((p) => p.id))} />
          <Button
            title={`Excluir (${selection.length})`}
            variant="danger"
            compact
            disabled={!selection.length}
            loading={bulkDelete.isPending}
            onPress={confirmBulkDelete}
          />
        </View>
      ) : can?.create ? (
        <Fab label="Novo Projeto" onPress={() => router.push("/projects/form")} />
      ) : null}

      <ActionSheet
        visible={!!menu}
        title={menu ? (menu.page === "status" ? "Alterar status" : `${menu.project.code} — ${menu.project.name}`) : ""}
        onClose={() => setMenu(null)}
        actions={menu ? menuActions(menu.project, menu.page) : []}
      />
      {draft ? (
        <FilterSheet
          draft={draft}
          options={options.data}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onApply={() => {
            setFilters(Object.fromEntries(Object.entries(draft).filter(([, v]) => v)))
            setDraft(null)
          }}
          onClear={() => {
            setFilters({})
            setDraft(null)
          }}
        />
      ) : null}
    </View>
  )
}

/** Selects first, then text filters, then switches — the web's filter box order. */
function FilterSheet({
  draft,
  options,
  onChange,
  onClose,
  onApply,
  onClear,
}: {
  draft: Filters
  options?: ProjectOptions
  onChange: (next: Filters) => void
  onClose: () => void
  onApply: () => void
  onClear: () => void
}) {
  const select = (key: string, label: string, list: PickerOption[]) => (
    <PickerField
      key={key}
      label={label}
      options={list}
      value={draft[key] ? [draft[key]] : []}
      onChange={(ids) => onChange({ ...draft, [key]: ids[0] ?? "" })}
      placeholder="Todos"
      clearable
    />
  )
  const defs = (options?.defs ?? []).filter((d) => FILTERABLE_TYPES.includes(d.type))

  return (
    <SheetModal visible title="Filtros" onClose={onClose} onApply={onApply} onClear={onClear}>
      {select("status", "Status", PROJECT_STATUSES.map((s) => ({ id: s, name: projectStatusLabel(s), color: projectStatusColor(s) })))}
      {select("health", "Saúde", PROJECT_HEALTHS.map((h) => ({ id: h, name: healthLabel(h), color: healthColor(h) })))}
      {select("priority", "Prioridade", priorityOptions.map((p) => ({ ...p, name: PRIORITY_LABELS[p.id], color: PRIORITY_COLORS[p.id] })))}
      {select("clientId", "Cliente", (options?.clients ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color })))}
      {select("managerId", "Gerente", (options?.users ?? []).map((u) => ({ id: u.id, name: u.name })))}
      {defs.filter((d) => d.type !== "TEXT").map((d) => select(`cf_${d.id}`, d.label, filterOptions(d, options?.users ?? [])))}
      {defs
        .filter((d) => d.type === "TEXT")
        .map((d) => (
          <TextField
            key={d.id}
            label={d.label}
            placeholder="Contém..."
            value={draft[`cf_${d.id}`] ?? ""}
            onChangeText={(t) => onChange({ ...draft, [`cf_${d.id}`]: t })}
          />
        ))}
      <SwitchRow
        label="Somente meus projetos"
        value={draft.mine === "true"}
        onChange={(v) => onChange({ ...draft, mine: v ? "true" : "" })}
      />
    </SheetModal>
  )
}

const ProjectCard = memo(function ProjectCard({
  project: p,
  users,
  defs,
  selected,
  onPress,
  onLongPress,
  onMenu,
}: {
  project: ProjectRow
  users: { id: string; name: string }[]
  defs: ProjectOptions["defs"]
  selected?: boolean
  onPress: () => void
  onLongPress?: () => void
  onMenu?: () => void
}) {
  const { colors } = useTheme()
  return (
    <Card accent={p.color} onPress={onPress} onLongPress={onLongPress} style={selected ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
      <Row style={{ alignItems: "flex-start" }} gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <Muted style={{ fontWeight: "700", color: p.color }}>{p.code}</Muted>
          <Text style={[font.heading, { color: colors.text }]} numberOfLines={2}>
            {p.name}
          </Text>
          <Muted numberOfLines={1}>
            {p.client?.name ?? "Interno"}
            {p.manager ? ` · ${p.manager.name}` : ""}
          </Muted>
        </View>
        {onMenu ? <IconButton icon="ellipsis-vertical" label={`Ações de ${p.name}`} onPress={onMenu} /> : null}
      </Row>
      <Row wrap gap={spacing.sm}>
        <View>
          <Badge label={projectStatusLabel(p.status)} color={projectStatusColor(p.status)} />
        </View>
        {p.health ? (
          <View>
            <Badge label={healthLabel(p.health)} color={healthColor(p.health)} />
          </View>
        ) : null}
        <View>
          <Badge label={priorityLabel(p.priority)} color={priorityColor(p.priority)} />
        </View>
      </Row>
      {p.isOverdue ? <Muted style={{ color: colors.error, fontWeight: "700" }}>Prazo do projeto vencido</Muted> : null}
      <Row gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <ProgressBar value={p.progress} color={p.color} />
        </View>
        <Muted style={{ fontWeight: "700", color: colors.text }}>{Math.round(p.progress)}%</Muted>
      </Row>
      <Row style={{ justifyContent: "space-between" }} wrap gap={spacing.sm}>
        <Muted>
          {p.doneCount}/{p.taskCount} tarefas{p.overdueCount ? ` · ${p.overdueCount} atrasada(s)` : ""}
        </Muted>
        <Muted>
          {hours(p.loggedHours)}
          {p.budgetHours ? ` / ${hours(p.budgetHours)}` : ""}
        </Muted>
        {p.plannedEndDate ? <Muted>Até {formatDate(p.plannedEndDate.slice(0, 10))}</Muted> : null}
      </Row>
      {defs.map((d) => {
        const value = formatFieldValue(d, p.customFields[d.id], users)
        return value ? (
          <Muted key={d.id} numberOfLines={1}>
            {d.label}: {value}
          </Muted>
        ) : null
      })}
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
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
    padding: spacing.md,
    paddingBottom: spacing.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
