/**
 * Generic registry list (src/crud/configs.ts): search, sort (every list), filters with the selects
 * first, infinite scroll, and per-row actions — edit, activate/deactivate and delete, both checked
 * by the server for blocking references (the message comes back as is).
 */
import { Ionicons } from "@expo/vector-icons"
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"

import { errorMessage } from "@/api/client"
import type { PeriodValue } from "@/api/hooks"
import { rpcWithTimeout, useRpcList, useRpcMutation, type ListQuery } from "@/api/rpc"
import { PeriodBar } from "@/components/period"
import { useSession } from "@/auth/session"
import { PickerField, PickerSheet } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import {
  Badge,
  Button,
  Card,
  Chip,
  ColorDot,
  EmptyState,
  ErrorState,
  Fab,
  FieldLabel,
  IconButton,
  Muted,
  ProgressBar,
  Row,
  SkeletonList,
} from "@/components/ui"
import { CRUD_CONFIGS } from "@/crud/configs"
import { handOff } from "@/crud/handoff"
import { useOptions } from "@/crud/options"
import type { CrudConfig, FilterDef, Item, ListMeta } from "@/crud/types"
import { periodArg } from "@/modules/clients/tabs"
import { formatNumber } from "@/lib/format"
import { font, radius, spacing, useTheme } from "@/theme/theme"

function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export default function CrudListScreen() {
  const { entity, ...params } = useLocalSearchParams<{ entity: string } & Record<string, string>>()
  const config = CRUD_CONFIGS[entity ?? ""]
  // "filter_<key>" params start the list filtered (e.g. a client's contracts).
  const [initialFilters] = useState(() =>
    Object.fromEntries(
      Object.entries(params).flatMap(([key, value]) =>
        key.startsWith("filter_") && typeof value === "string" && value ? [[key.slice(7), value]] : []
      )
    )
  )
  if (!config) return <EmptyState icon="alert-circle-outline" title="Tela não encontrada" />
  return <CrudList config={config} initialFilters={initialFilters} />
}

function Separator() {
  return <View style={{ height: spacing.sm }} />
}

function CrudList({ config, initialFilters }: { config: CrudConfig; initialFilters: Record<string, string> }) {
  const { colors } = useTheme()
  const { can } = useSession()
  const toast = useToast()
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState(config.sorts[0]?.id ?? "name:asc")
  const [filters, setFilters] = useState<Record<string, string | undefined>>(initialFilters)
  const [period, setPeriod] = useState<PeriodValue>(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  })
  const [sortOpen, setSortOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const debounced = useDebounced(search)

  const query = useMemo<ListQuery>(() => {
    const [field, direction] = sort.split(":")
    const paramFilters = Object.fromEntries(
      (config.paramFilters ?? []).flatMap((key) => (filters[key] ? [[key, filters[key]]] : []))
    )
    return {
      search: debounced.trim() || undefined,
      sort: { field, direction: direction === "asc" ? "asc" : "desc" },
      filters: Object.keys(paramFilters).length ? paramFilters : undefined,
    }
  }, [debounced, sort, filters, config.paramFilters])
  const extraArgs = useMemo(
    () => [...(config.listArgs?.(filters) ?? []), ...(config.period ? [periodArg(period)] : [])],
    [config, filters, period]
  )
  const list = useRpcList<Item>(config.rpc.list, query, extraArgs)
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.data) ?? [], [list.data])
  const total = list.data?.pages[0]?.meta.total
  const listMeta = useMemo<ListMeta>(() => (list.data?.pages[0] ?? {}) as ListMeta, [list.data])
  const note = config.note?.(listMeta)
  // Keys without a filter of their own are the list's scope (e.g. the endpoint type): not counted, not cleared.
  const filterKeys = new Set<string>((config.filters ?? []).map((f) => f.key))
  const activeFilters = Object.entries(filters).filter(([key, value]) => filterKeys.has(key) && value).length
  const clearFilters = () => setFilters((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !filterKeys.has(key))))

  const remove = useRpcMutation(config.rpc.remove ?? "none")
  const setStatus = useRpcMutation(config.rpc.setStatus ?? "none")

  // Selection mode of the bulk delete (the web table's checkboxes).
  const [selected, setSelected] = useState<string[] | null>(null)
  const bulk = useRpcMutation<{ deletedCount: number; blocked: { id: string; reasons: unknown }[] }>(
    config.rpc.bulkRemove ?? "none"
  )

  const canCreate = !!config.rpc.create && can(config.resource, config.writeAction ?? "create")
  const canUpdate = !!config.rpc.update && can(config.resource, config.writeAction ?? "update")
  const canDelete = !!config.rpc.remove && can(config.resource, config.writeAction ?? "delete")

  const refresh = async () => {
    setRefreshing(true)
    try {
      await list.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  const edit = useCallback(
    (item: Item) => {
      handOff(config.key, item)
      router.push({ pathname: "/crud/[entity]/form", params: { entity: config.key, id: item.id } })
    },
    [config.key]
  )

  const confirmDelete = useCallback(
    (item: Item) => {
      Alert.alert(
        `Excluir ${config.singular}?`,
        `“${config.row.title(item)}” será excluído(a). Esta ação não pode ser desfeita.`,
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Excluir",
            style: "destructive",
            onPress: () =>
              remove.mutate([item.id], {
                onSuccess: () => toast(`${capitalize(config.singular)} excluído(a)`),
                onError: (error) => Alert.alert("Não foi possível excluir", errorMessage(error)),
              }),
          },
        ]
      )
    },
    [config, remove, toast]
  )

  const toggleStatus = useCallback(
    (item: Item) => {
      const active = config.row.active?.(item) ?? true
      const run = () =>
        setStatus.mutate([item.id, !active], {
          onSuccess: () => toast(active ? "Registro inativado" : "Registro ativado"),
          onError: (error) =>
            Alert.alert(active ? "Não foi possível inativar" : "Não foi possível ativar", errorMessage(error)),
        })
      if (!active) return run()
      Alert.alert(`Inativar ${config.singular}?`, `“${config.row.title(item)}” deixa de aparecer nas seleções.`, [
        { text: "Cancelar", style: "cancel" },
        { text: "Inativar", style: "destructive", onPress: run },
      ])
    },
    [config, setStatus, toast]
  )

  const confirmBulk = () => {
    if (!selected?.length) return
    Alert.alert(`Excluir ${selected.length} registro(s)?`, "Registros com vínculos não são excluídos.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          bulk.mutate([selected], {
            onSuccess: (result) => {
              setSelected(null)
              toast(`${result.deletedCount} excluído(s)`)
              if (!result.blocked.length) return
              const lines = result.blocked.map((b) => {
                const item = items.find((i) => i.id === b.id)
                const reasons = Array.isArray(b.reasons) ? b.reasons.join(", ") : String(b.reasons)
                return `• ${item ? config.row.title(item) : b.id}: ${reasons}`
              })
              Alert.alert(`${result.blocked.length} não excluído(s)`, lines.join("\n"))
            },
            onError: (error) => Alert.alert("Não foi possível excluir", errorMessage(error)),
          }),
      },
    ])
  }

  const openActions = useCallback(
    (item: Item) => {
      const actions: { label: string; destructive?: boolean; run: () => void }[] = []
      if (canUpdate) actions.push({ label: "Editar", run: () => edit(item) })
      if (config.rpc.setStatus && canUpdate) {
        const active = config.row.active?.(item) ?? true
        actions.push({ label: active ? "Inativar" : "Ativar", destructive: active, run: () => toggleStatus(item) })
      }
      if (canDelete) actions.push({ label: "Excluir", destructive: true, run: () => confirmDelete(item) })
      for (const action of config.actions?.(item, can, listMeta) ?? []) {
        actions.push({
          label: action.label,
          destructive: action.destructive,
          run: () => {
            if (action.href) {
              if (action.handOff) handOff(config.key, item)
              router.push(action.href)
              return
            }
            const call = action.rpc
            if (!call) return
            const go = () =>
              rpcWithTimeout(call.timeoutMs ?? 60_000, call.name, ...call.args)
                .then((result) => {
                  toast(action.success?.(result) ?? "Concluído")
                  void list.refetch()
                })
                .catch((error) => Alert.alert(action.label, errorMessage(error)))
            if (!action.confirm) return void go()
            Alert.alert(action.confirm.title, action.confirm.message, [
              { text: "Cancelar", style: "cancel" },
              { text: action.confirm.label, onPress: () => void go() },
            ])
          },
        })
      }
      for (const link of config.links?.(item, can) ?? []) actions.push({ label: link.label, run: () => router.push(link.href) })
      if (!actions.length) return
      if (Platform.OS === "ios") {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: config.row.title(item),
            options: [...actions.map((a) => a.label), "Cancelar"],
            cancelButtonIndex: actions.length,
            destructiveButtonIndex: actions.flatMap((a, i) => (a.destructive ? [i] : [])),
          },
          (index) => actions[index]?.run()
        )
      } else {
        Alert.alert(config.row.title(item), undefined, [
          ...actions.map((a) => ({
            text: a.label,
            style: a.destructive ? ("destructive" as const) : undefined,
            onPress: a.run,
          })),
          { text: "Cancelar", style: "cancel" as const },
        ])
      }
    },
    [canUpdate, canDelete, config, edit, toggleStatus, confirmDelete, can, listMeta, toast, list]
  )

  const renderItem = useCallback(
    ({ item }: { item: Item }) => (
      <CrudRow
        config={config}
        item={item}
        meta={listMeta}
        checked={selected ? selected.includes(item.id) : undefined}
        onPress={() => {
          if (selected) {
            setSelected(selected.includes(item.id) ? selected.filter((id) => id !== item.id) : [...selected, item.id])
            return
          }
          const target = config.row.open?.(item, can)
          if (target) router.push(target)
          else if (canUpdate) edit(item)
          else openActions(item)
        }}
        onMore={
          !selected && (canUpdate || canDelete || config.links || config.actions)
            ? () => openActions(item)
            : undefined
        }
      />
    ),
    [config, canUpdate, canDelete, edit, openActions, can, listMeta, selected]
  )

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <Row gap={spacing.sm}>
        <View style={[styles.search, { backgroundColor: colors.input, borderColor: colors.border }]}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={`Buscar ${config.title.toLowerCase()}…`}
            placeholderTextColor={colors.subtle}
            style={[font.body, { flex: 1, color: colors.text, paddingVertical: Platform.OS === "ios" ? 11 : 7 }]}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel={`Buscar ${config.title}`}
          />
          {search ? (
            <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityLabel="Limpar busca">
              <Ionicons name="close-circle" size={18} color={colors.subtle} />
            </Pressable>
          ) : null}
        </View>
        {config.filters?.length ? (
          <IconButton
            icon="options-outline"
            label="Filtros"
            onPress={() => setFiltersOpen(true)}
            badge={activeFilters > 0}
          />
        ) : null}
        <IconButton icon="swap-vertical" label="Ordenar" onPress={() => setSortOpen(true)} />
      </Row>
      {activeFilters > 0 ? (
        <Row wrap gap={spacing.sm}>
          <Chip label={`${activeFilters} filtro(s)`} selected onPress={() => setFiltersOpen(true)} />
          <Chip label="Limpar" icon="close" onPress={clearFilters} />
        </Row>
      ) : null}
      {config.period ? <PeriodBar value={period} onChange={setPeriod} /> : null}
      {note ? <Muted>{note}</Muted> : null}
      {config.listActions
        ?.filter((a) => can(config.resource, a.action))
        .map((a) => (
          <Button key={a.label} title={a.label} icon={a.icon} variant="secondary" onPress={() => router.push(a.href)} />
        ))}
      <Row style={{ justifyContent: "space-between" }}>
        {total !== undefined ? (
          <Muted>
            {formatNumber(total, 0)} {total === 1 ? "registro" : "registros"}
          </Muted>
        ) : (
          <View />
        )}
        {config.rpc.bulkRemove && can(config.resource, config.writeAction ?? "delete") && items.length ? (
          <Chip
            label={selected ? "Cancelar seleção" : "Selecionar"}
            selected={!!selected}
            onPress={() => setSelected(selected ? null : [])}
          />
        ) : null}
      </Row>
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: config.title }} />
      <FlatList
        data={list.isPending ? [] : items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage && !list.isFetching) void list.fetchNextPage()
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
        style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}
        ListEmptyComponent={
          list.isPending ? (
            <SkeletonList height={64} />
          ) : list.isError ? (
            <ErrorState
              message={errorMessage(list.error)}
              onRetry={() => void list.refetch()}
              retrying={list.isFetching}
            />
          ) : search || activeFilters ? (
            <EmptyState
              icon="search-outline"
              title="Nada encontrado"
              message="Ajuste a busca ou os filtros."
              action={
                <Button
                  title="Limpar busca e filtros"
                  variant="secondary"
                  onPress={() => {
                    setSearch("")
                    clearFilters()
                  }}
                />
              }
            />
          ) : (
            <EmptyState
              icon={config.emptyIcon ?? config.icon}
              title={`Nenhum(a) ${config.singular} cadastrado(a)`}
              message={canCreate ? "Toque em “Novo” para cadastrar." : undefined}
            />
          )
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.primary} />
          ) : undefined
        }
      />
      {selected ? (
        <Fab icon="trash-outline" label={`Excluir (${selected.length})`} onPress={confirmBulk} />
      ) : canCreate ? (
        <Fab
          label="Novo"
          onPress={() =>
            router.push({
              pathname: "/crud/[entity]/form",
              params: {
                entity: config.key,
                ...Object.fromEntries(
                  (config.presetFromFilters ?? []).flatMap((key) =>
                    filters[key] ? [[`preset_${key}`, filters[key]]] : []
                  )
                ),
              },
            })
          }
        />
      ) : null}
      <PickerSheet
        visible={sortOpen}
        title="Ordenar por"
        options={config.sorts}
        selected={[sort]}
        onClose={() => setSortOpen(false)}
        onChange={(ids) => ids[0] && setSort(ids[0])}
      />
      {config.filters?.length ? (
        <FiltersSheet
          visible={filtersOpen}
          filters={config.filters}
          value={filters}
          onClose={() => setFiltersOpen(false)}
          onApply={setFilters}
        />
      ) : null}
    </View>
  )
}

function CrudRow({
  config,
  item,
  meta,
  checked,
  onPress,
  onMore,
}: {
  /** Set only in selection mode. */
  checked?: boolean
  config: CrudConfig
  item: Item
  meta: ListMeta
  onPress: () => void
  onMore?: () => void
}) {
  const { colors } = useTheme()
  const color = config.row.color?.(item)
  const active = config.row.active?.(item) ?? true
  const subtitle = config.row.subtitle?.(item)
  const badges = config.row.badges?.(item) ?? []
  const lines = config.row.lines?.(item, meta) ?? []
  const progress = config.row.progress?.(item, meta)
  return (
    <Card onPress={onPress} onLongPress={onMore} style={{ paddingVertical: spacing.md, opacity: active ? 1 : 0.6 }}>
      <Row gap={spacing.md}>
        {checked !== undefined ? (
          <Ionicons
            name={checked ? "checkbox" : "square-outline"}
            size={22}
            color={checked ? colors.primary : colors.muted}
          />
        ) : null}
        {color ? <ColorDot color={color} size={14} /> : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[font.body, { color: colors.text, fontWeight: "600" }]} numberOfLines={2}>
            {config.row.title(item)}
          </Text>
          {subtitle ? <Muted numberOfLines={2}>{subtitle}</Muted> : null}
          {lines.map((line, i) => (
            <Muted key={`${i}:${line}`}>{line}</Muted>
          ))}
          {progress ? (
            <View style={{ gap: 4, marginTop: 6 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Muted>{progress.label}</Muted>
                {progress.caption ? (
                  <Text style={[font.small, { color: progress.color, fontWeight: "700" }]}>{progress.caption}</Text>
                ) : null}
              </Row>
              <ProgressBar value={Math.min(progress.value, 100)} color={progress.color} height={6} />
              {progress.details?.map((d) => (
                <Muted key={d}>{d}</Muted>
              ))}
            </View>
          ) : null}
          {badges.length || !active ? (
            <Row wrap gap={6} style={{ marginTop: 4 }}>
              {!active ? <Badge label="Inativo" color={colors.muted} /> : null}
              {badges.map((b) => (
                <Badge key={b.label} label={b.label} color={b.color} />
              ))}
            </Row>
          ) : null}
        </View>
        {onMore ? (
          <Pressable onPress={onMore} hitSlop={12} accessibilityRole="button" accessibilityLabel="Ações">
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </Row>
    </Card>
  )
}

function FiltersSheet({
  visible,
  filters,
  value,
  onClose,
  onApply,
}: {
  visible: boolean
  filters: FilterDef[]
  value: Record<string, string | undefined>
  onClose: () => void
  onApply: (v: Record<string, string | undefined>) => void
}) {
  const [draft, setDraft] = useState(value)
  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) setDraft(value)
  }
  // Selects first, then the status chips (standing rule of the filter boxes).
  const ordered = [...filters].sort((a, b) => (a.type === "select" ? 0 : 1) - (b.type === "select" ? 0 : 1))
  return (
    <SheetModal
      visible={visible}
      title="Filtros"
      onClose={onClose}
      onClear={() => setDraft({})}
      onApply={() => {
        onApply(draft)
        onClose()
      }}
    >
      {ordered.map((filter) =>
        filter.type === "select" ? (
          <SelectFilter
            key={filter.key}
            filter={filter}
            value={draft[filter.key]}
            onChange={(v) => setDraft((d) => ({ ...d, [filter.key]: v }))}
          />
        ) : (
          <View key={filter.key} style={{ gap: spacing.sm }}>
            <FieldLabel label={filter.label} />
            <Row wrap gap={spacing.sm}>
              {[
                { id: undefined, label: "Todos" },
                { id: "true", label: "Ativos" },
                { id: "false", label: "Inativos" },
              ].map((option) => (
                <Chip
                  key={option.label}
                  label={option.label}
                  selected={draft[filter.key] === option.id}
                  onPress={() => setDraft((d) => ({ ...d, [filter.key]: option.id }))}
                />
              ))}
            </Row>
          </View>
        )
      )}
    </SheetModal>
  )
}

function SelectFilter({
  filter,
  value,
  onChange,
}: {
  filter: Extract<FilterDef, { type: "select" }>
  value?: string
  onChange: (v: string | undefined) => void
}) {
  const [search, setSearch] = useState("")
  const term = useDebounced(search)
  const searchable = !Array.isArray(filter.options) && !!filter.options.search
  const loaded = useOptions(filter.options, undefined, term)
  const ids = value ? value.split(",").filter(Boolean) : []
  // A chosen value stays visible even when the current search does not return it.
  const options = [
    ...ids.filter((id) => !loaded.options.some((o) => o.id === id)).map((id) => ({ id, name: id })),
    ...loaded.options,
  ]
  return (
    <PickerField
      onSearch={searchable ? setSearch : undefined}
      label={filter.label}
      multiple={filter.multiple}
      clearable
      options={options}
      value={ids}
      onChange={(next) => onChange(next.length ? next.join(",") : undefined)}
    />
  )
}

const styles = StyleSheet.create({
  search: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
})
