/** Demandas: search, period, filters and sort over the same list as /operations/demands. */
import { Ionicons } from "@expo/vector-icons"
import { router } from "expo-router"
import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { errorMessage } from "@/api/client"
import { currentPeriod, useDemandList, useDemandOptions, type PeriodValue } from "@/api/hooks"
import type { Demand, DemandFilters, DemandOptions } from "@/api/types"
import { DemandCard } from "@/components/demand-card"
import { PeriodBar } from "@/components/period"
import { PickerField, PickerSheet } from "@/components/picker"
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Fab,
  FieldLabel,
  IconButton,
  Muted,
  Row,
  SkeletonList,
  tap,
} from "@/components/ui"
import { formatHours, formatNumber } from "@/lib/format"
import { DEMAND_STATUSES, PRIORITIES, priorityColor, priorityLabel, statusColor, statusLabel } from "@/lib/labels"
import { font, radius, spacing, useTheme } from "@/theme/theme"

const SORTS = [
  { id: "date:desc", name: "Data (mais recentes)" },
  { id: "date:asc", name: "Data (mais antigas)" },
  { id: "createdAt:desc", name: "Criadas por último" },
  { id: "durationMinutes:desc", name: "Maior duração" },
  { id: "name:asc", name: "Nome (A–Z)" },
  { id: "priority:desc", name: "Prioridade" },
]

const FILTER_KEYS: (keyof DemandFilters)[] = [
  "clientId",
  "analystId",
  "projectId",
  "demandTypeId",
  "tagId",
  "status",
  "priority",
]

function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

const split = (value?: string) => (value ? value.split(",").filter(Boolean) : [])
const join = (ids: string[]) => (ids.length ? ids.join(",") : undefined)

export default function DemandsScreen() {
  const { colors } = useTheme()
  const [period, setPeriod] = useState<PeriodValue>(() => currentPeriod())
  const [search, setSearch] = useState("")
  const [filters, setFilters] = useState<DemandFilters>({})
  const [sort, setSort] = useState("date:desc")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sortOpen, setSortOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const debouncedSearch = useDebounced(search)

  const options = useDemandOptions(period)
  const params = useMemo(
    () => ({ period, search: debouncedSearch, filters, sort }),
    [period, debouncedSearch, filters, sort]
  )
  const list = useDemandList(params)

  const demands = useMemo(() => list.data?.pages.flatMap((p) => p.data) ?? [], [list.data])
  const first = list.data?.pages[0]
  const activeFilters = FILTER_KEYS.filter((k) => filters[k]).length

  const refresh = async () => {
    setRefreshing(true)
    try {
      await Promise.all([list.refetch(), options.refetch()])
    } finally {
      setRefreshing(false)
    }
  }

  const loadMore = () => {
    if (list.hasNextPage && !list.isFetchingNextPage && !list.isFetching) void list.fetchNextPage()
  }

  const open = useCallback((demand: Demand) => router.push({ pathname: "/demand/[id]", params: { id: demand.id } }), [])
  const renderItem = useCallback(
    ({ item }: { item: Demand }) => <DemandCard demand={item} onPress={() => open(item)} />,
    [open]
  )

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <Row gap={spacing.sm}>
        <View style={[styles.search, { backgroundColor: colors.input, borderColor: colors.border }]}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar demanda, cliente, analista…"
            placeholderTextColor={colors.subtle}
            style={[font.body, { flex: 1, color: colors.text, paddingVertical: Platform.OS === "ios" ? 11 : 7 }]}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Buscar demandas"
          />
          {search ? (
            <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityLabel="Limpar busca">
              <Ionicons name="close-circle" size={18} color={colors.subtle} />
            </Pressable>
          ) : null}
        </View>
        <View>
          <IconButton
            icon="options-outline"
            label="Filtros"
            onPress={() => setFiltersOpen(true)}
            badge={activeFilters > 0}
          />
        </View>
        <IconButton icon="swap-vertical" label="Ordenar" onPress={() => setSortOpen(true)} />
      </Row>
      <PeriodBar value={period} onChange={setPeriod} />
      {activeFilters > 0 ? <ActiveFilters filters={filters} options={options.data} onChange={setFilters} /> : null}
      {first ? (
        <Row style={{ justifyContent: "space-between" }}>
          <Muted>
            {formatNumber(first.meta.total, 0)} {first.meta.total === 1 ? "demanda" : "demandas"}
          </Muted>
          <Muted style={{ fontWeight: "600" }}>Total: {formatHours(first.totalHours)}</Muted>
        </Row>
      ) : null}
    </View>
  )

  const canCreate = !!options.data?.can.create

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={list.isPending ? [] : demands}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        removeClippedSubviews={Platform.OS === "android"}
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
            <SkeletonList />
          ) : list.isError ? (
            <ErrorState
              message={errorMessage(list.error)}
              onRetry={() => void list.refetch()}
              retrying={list.isFetching}
            />
          ) : search || activeFilters ? (
            <EmptyState
              icon="search-outline"
              title="Nenhuma demanda encontrada"
              message="Ajuste a busca ou os filtros."
              action={
                <Button
                  title="Limpar busca e filtros"
                  variant="secondary"
                  onPress={() => {
                    setSearch("")
                    setFilters({})
                  }}
                />
              }
            />
          ) : (
            <EmptyState
              icon="calendar-clear-outline"
              title="Nenhuma demanda no período"
              message={canCreate ? "Toque em “Nova” para registrar uma demanda." : "Escolha outro período."}
            />
          )
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.primary} />
          ) : list.isError && demands.length ? (
            <Button title="Tentar carregar mais" variant="ghost" onPress={() => void list.fetchNextPage()} />
          ) : undefined
        }
      />
      {canCreate ? <Fab label="Nova" onPress={() => router.push("/demand/form")} /> : null}

      <FiltersModal
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        value={filters}
        onApply={setFilters}
        options={options.data}
      />
      <PickerSheet
        visible={sortOpen}
        title="Ordenar por"
        options={SORTS}
        selected={[sort]}
        onClose={() => setSortOpen(false)}
        onChange={(ids) => ids[0] && setSort(ids[0])}
      />
    </View>
  )
}

function Separator() {
  return <View style={{ height: spacing.md }} />
}

function ActiveFilters({
  filters,
  options,
  onChange,
}: {
  filters: DemandFilters
  options?: DemandOptions
  onChange: (f: DemandFilters) => void
}) {
  const f = options?.filters
  const name = (list: { id: string; name: string }[] | undefined, id: string) =>
    list?.find((x) => x.id === id)?.name ?? "…"
  const chips: { key: keyof DemandFilters; id: string; label: string }[] = []
  for (const id of split(filters.clientId)) chips.push({ key: "clientId", id, label: name(f?.clients, id) })
  for (const id of split(filters.analystId)) chips.push({ key: "analystId", id, label: name(f?.analysts, id) })
  for (const id of split(filters.projectId)) chips.push({ key: "projectId", id, label: name(f?.projects, id) })
  for (const id of split(filters.demandTypeId)) chips.push({ key: "demandTypeId", id, label: name(f?.demandTypes, id) })
  for (const id of split(filters.tagId)) chips.push({ key: "tagId", id, label: name(f?.tags, id) })
  for (const id of split(filters.status)) chips.push({ key: "status", id, label: statusLabel(id) })
  for (const id of split(filters.priority)) chips.push({ key: "priority", id, label: priorityLabel(id) })

  const remove = (key: keyof DemandFilters, id: string) =>
    onChange({ ...filters, [key]: join(split(filters[key]).filter((x) => x !== id)) })

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
      {chips.map((c) => (
        <Chip key={`${c.key}-${c.id}`} label={c.label} selected onRemove={() => remove(c.key, c.id)} />
      ))}
      <Chip label="Limpar" icon="close" onPress={() => onChange({})} />
    </ScrollView>
  )
}

function FiltersModal({
  visible,
  onClose,
  value,
  onApply,
  options,
}: {
  visible: boolean
  onClose: () => void
  value: DemandFilters
  onApply: (f: DemandFilters) => void
  options?: DemandOptions
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const [draft, setDraft] = useState<DemandFilters>(value)
  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) setDraft(value)
  }

  const f = options?.filters
  const set = (key: keyof DemandFilters) => (ids: string[]) => setDraft((d) => ({ ...d, [key]: join(ids) }))
  const statuses = f?.statuses.length ? DEMAND_STATUSES.filter((s) => f.statuses.includes(s)) : DEMAND_STATUSES
  const priorities = f?.priorities.length ? PRIORITIES.filter((p) => f.priorities.includes(p)) : PRIORITIES
  const toggle = (key: "status" | "priority", id: string) => {
    const current = split(draft[key])
    set(key)(current.includes(id) ? current.filter((x) => x !== id) : [...current, id])
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : undefined}
      onRequestClose={onClose}
      statusBarTranslucent={Platform.OS === "android"}
    >
      <View
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === "android" ? insets.top : 0 }}
      >
        <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" style={{ width: 80 }}>
            <Text style={[font.body, { color: colors.primary }]}>Cancelar</Text>
          </Pressable>
          <Text style={[font.heading, { color: colors.text, flex: 1, textAlign: "center" }]}>Filtros</Text>
          <Pressable
            onPress={() => setDraft({})}
            hitSlop={10}
            accessibilityRole="button"
            style={{ width: 80, alignItems: "flex-end" }}
          >
            <Text style={[font.body, { color: colors.primary }]}>Limpar</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 120 }}>
          <Muted>Só aparecem os valores usados em demandas do período escolhido.</Muted>
          <PickerField
            label="Clientes"
            multiple
            options={f?.clients ?? []}
            value={split(draft.clientId)}
            onChange={set("clientId")}
            emptyText="Nenhum cliente no período."
          />
          {f && f.analysts.length > 0 ? (
            <PickerField
              label="Analistas"
              multiple
              options={f.analysts}
              value={split(draft.analystId)}
              onChange={set("analystId")}
            />
          ) : null}
          {f && f.projects.length > 0 ? (
            <PickerField
              label="Projetos"
              multiple
              options={f.projects.map((p) => ({ id: p.id, name: p.name, subtitle: p.code, color: p.color }))}
              value={split(draft.projectId)}
              onChange={set("projectId")}
            />
          ) : null}
          {f && f.demandTypes.length > 0 ? (
            <PickerField
              label="Tipos de demanda"
              multiple
              options={f.demandTypes}
              value={split(draft.demandTypeId)}
              onChange={set("demandTypeId")}
            />
          ) : null}
          {f && f.tags.length > 0 ? (
            <PickerField label="Tags" multiple options={f.tags} value={split(draft.tagId)} onChange={set("tagId")} />
          ) : null}
          <View style={{ gap: spacing.sm }}>
            <FieldLabel label="Status" />
            <Row wrap gap={spacing.sm}>
              {statuses.map((s) => (
                <Chip
                  key={s}
                  label={statusLabel(s)}
                  color={statusColor(s)}
                  selected={split(draft.status).includes(s)}
                  onPress={() => toggle("status", s)}
                />
              ))}
            </Row>
          </View>
          <View style={{ gap: spacing.sm }}>
            <FieldLabel label="Prioridade" />
            <Row wrap gap={spacing.sm}>
              {priorities.map((p) => (
                <Chip
                  key={p}
                  label={priorityLabel(p)}
                  color={priorityColor(p)}
                  selected={split(draft.priority).includes(p)}
                  onPress={() => toggle("priority", p)}
                />
              ))}
            </Row>
          </View>
        </ScrollView>
        <View
          style={[
            styles.footer,
            { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: insets.bottom + spacing.md },
          ]}
        >
          <Button
            title="Aplicar filtros"
            icon="checkmark"
            onPress={() => {
              tap()
              onApply(draft)
              onClose()
            }}
          />
        </View>
      </View>
    </Modal>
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
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
