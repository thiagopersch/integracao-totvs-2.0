/**
 * Demandas: search, period, filters and sort over the same list as /operations/demands, with the
 * web toolbar — export (XLSX/PDF), spreadsheet import — and the table's selection (long press):
 * bulk edit and bulk delete, plus the hours per client of the filtered list.
 */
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
import { useRpcMutation } from "@/api/rpc"
import type { ClientHours, Demand, DemandFilters, DemandOptions } from "@/api/types"
import { DateField } from "@/components/datetime"
import { DemandCard } from "@/components/demand-card"
import { PeriodBar } from "@/components/period"
import { useToast } from "@/components/toast"
import { BulkEditDemandsSheet } from "@/modules/demands/bulk-edit-sheet"
import { DeleteDemandsSheet } from "@/modules/demands/delete-sheet"
import { ExportDemandsSheet } from "@/modules/demands/export-sheet"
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
import { formatDate, formatHours, formatNumber } from "@/lib/format"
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
  "branchId",
  "analystId",
  "projectId",
  "requesterId",
  "departmentId",
  "demandTypeId",
  "tagId",
  "status",
  "priority",
  "dateFrom",
  "minDuration",
]

/** Steps and floor of the web's "Duração mínima" slider (minutes). */
const MIN_DURATION_STEP = 15
const MIN_DURATION_FLOOR_MAX = 8 * 60
const formatDurationHours = (minutes: number) =>
  (minutes / 60).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Setor filter: only the departments of the chosen clients (all when no client is chosen). */
function departmentsForClients(departments: DemandOptions["filters"]["departments"], clientIds: string[]) {
  if (!clientIds.length) return departments
  const selected = new Set(clientIds)
  return departments.filter((d) => d.clientIds.some((id) => selected.has(id)))
}

/** Filial filter options: the chosen clients' (all when none), named with the client when it helps. */
function branchFilterOptions(filters: DemandOptions["filters"] | undefined, clientIds: string[]) {
  const listed = (filters?.branches ?? []).filter((b) => !clientIds.length || clientIds.includes(b.clientId))
  if (new Set(listed.map((b) => b.clientId)).size < 2) return listed
  const clients = new Map((filters?.clients ?? []).map((c) => [c.id, c.name]))
  return listed.map((b) => ({ ...b, name: `${clients.get(b.clientId) ?? "…"} — ${b.name}` }))
}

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
  const [menuOpen, setMenuOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  /** null = not selecting; else the selected demand ids. */
  const [selection, setSelection] = useState<string[] | null>(null)
  const debouncedSearch = useDebounced(search)
  const toast = useToast()
  const bulkDelete = useRpcMutation<{ success: true; deletedCount: number }, [string[]]>("demands.bulkDelete", {
    invalidate: ["demands", "demand", "dashboard", "projects", "contracts"],
  })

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

  const can = options.data?.can
  const canSelect = !!(can?.update || can?.delete)
  const selecting = selection !== null
  const selectedSet = useMemo(() => new Set(selection ?? []), [selection])
  const selectedRows = useMemo(() => demands.filter((d) => selectedSet.has(d.id)), [demands, selectedSet])

  const toggleSelected = useCallback(
    (id: string) =>
      setSelection((prev) => {
        const current = prev ?? []
        return current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
      }),
    []
  )
  const open = useCallback((demand: Demand) => router.push({ pathname: "/demand/[id]", params: { id: demand.id } }), [])
  const renderItem = useCallback(
    ({ item }: { item: Demand }) => (
      <DemandCard
        demand={item}
        selected={selecting ? selectedSet.has(item.id) : undefined}
        onPress={() => (selecting ? toggleSelected(item.id) : open(item))}
        onLongPress={canSelect ? () => toggleSelected(item.id) : undefined}
      />
    ),
    [open, selecting, selectedSet, toggleSelected, canSelect]
  )

  const confirmBulkDelete = () => {
    bulkDelete.mutate([selectedRows.map((d) => d.id)], {
      onSuccess: (result) => {
        toast(`${result.deletedCount} demanda(s) excluída(s)`)
        setDeleteOpen(false)
        setSelection(null)
      },
      onError: (error) => toast(errorMessage(error) || "Erro ao excluir demandas", "error"),
    })
  }

  const menuOptions = [
    ...(can?.export ? [{ id: "export", name: "Exportar (XLSX / PDF)" }] : []),
    ...(can?.import ? [{ id: "import", name: "Importar planilha" }] : []),
    ...(canSelect ? [{ id: "select", name: "Selecionar demandas" }] : []),
  ]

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
        {menuOptions.length ? (
          <IconButton icon="ellipsis-horizontal" label="Mais ações" onPress={() => setMenuOpen(true)} />
        ) : null}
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
      {first && first.totalsByClient.length > 1 ? <TotalsByClient totals={first.totalsByClient} /> : null}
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
      {selecting ? (
        <SelectionBar
          count={selectedRows.length}
          allSelected={demands.length > 0 && selectedRows.length === demands.length}
          canUpdate={!!can?.update && !!options.data?.form}
          canDelete={!!can?.delete}
          onSelectAll={() =>
            setSelection(selectedRows.length === demands.length ? [] : demands.map((d) => d.id))
          }
          onEdit={() => setBulkOpen(true)}
          onDelete={() => setDeleteOpen(true)}
          onCancel={() => setSelection(null)}
        />
      ) : canCreate ? (
        <Fab label="Nova" onPress={() => router.push("/demand/form")} />
      ) : null}

      <PickerSheet
        visible={menuOpen}
        title="Ações"
        options={menuOptions}
        selected={[]}
        onClose={() => setMenuOpen(false)}
        onChange={(ids) => {
          setMenuOpen(false)
          if (ids[0] === "export") setExportOpen(true)
          else if (ids[0] === "import") router.push("/demand/import")
          else if (ids[0] === "select") setSelection([])
        }}
      />
      <ExportDemandsSheet
        visible={exportOpen}
        onClose={() => setExportOpen(false)}
        clients={options.data?.form?.clients ?? options.data?.filters.clients ?? []}
        branches={options.data?.form?.branches ?? options.data?.filters.branches ?? []}
      />
      {options.data?.form ? (
        <BulkEditDemandsSheet
          visible={bulkOpen}
          rows={selectedRows}
          form={options.data.form}
          onClose={() => setBulkOpen(false)}
          onSaved={(allUpdated, failedIds) => setSelection(allUpdated ? null : failedIds)}
        />
      ) : null}
      <DeleteDemandsSheet
        visible={deleteOpen}
        ids={selectedRows.map((d) => d.id)}
        loading={bulkDelete.isPending}
        onClose={() => setDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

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
  for (const id of split(filters.branchId)) chips.push({ key: "branchId", id, label: name(f?.branches, id) })
  for (const id of split(filters.analystId)) chips.push({ key: "analystId", id, label: name(f?.analysts, id) })
  for (const id of split(filters.projectId)) chips.push({ key: "projectId", id, label: name(f?.projects, id) })
  for (const id of split(filters.demandTypeId)) chips.push({ key: "demandTypeId", id, label: name(f?.demandTypes, id) })
  for (const id of split(filters.requesterId)) chips.push({ key: "requesterId", id, label: name(f?.requesters, id) })
  for (const id of split(filters.departmentId)) chips.push({ key: "departmentId", id, label: name(f?.departments, id) })
  for (const id of split(filters.tagId)) chips.push({ key: "tagId", id, label: name(f?.tags, id) })
  for (const id of split(filters.status)) chips.push({ key: "status", id, label: statusLabel(id) })
  for (const id of split(filters.priority)) chips.push({ key: "priority", id, label: priorityLabel(id) })

  const remove = (key: keyof DemandFilters, id: string) =>
    onChange({ ...filters, [key]: join(split(filters[key]).filter((x) => x !== id)) })
  const dateLabel = filters.dateFrom
    ? filters.dateTo && filters.dateTo !== filters.dateFrom
      ? `${formatDate(filters.dateFrom)} – ${formatDate(filters.dateTo)}`
      : formatDate(filters.dateFrom)
    : null

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
      {chips.map((c) => (
        <Chip key={`${c.key}-${c.id}`} label={c.label} selected onRemove={() => remove(c.key, c.id)} />
      ))}
      {dateLabel ? (
        <Chip
          label={dateLabel}
          icon="calendar-outline"
          selected
          onRemove={() => onChange({ ...filters, dateFrom: undefined, dateTo: undefined })}
        />
      ) : null}
      {Number(filters.minDuration) > 0 ? (
        <Chip
          label={`≥ ${formatDurationHours(Number(filters.minDuration))}h`}
          icon="timer-outline"
          selected
          onRemove={() => onChange({ ...filters, minDuration: undefined })}
        />
      ) : null}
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
            onChange={(ids) =>
              setDraft((d) => {
                // Picking clients narrows the Setor filter: departments of none of them are dropped.
                const allowed = new Set(departmentsForClients(f?.departments ?? [], ids).map((x) => x.id))
                const ownBranches = new Set(branchFilterOptions(f, ids).map((x) => x.id))
                return {
                  ...d,
                  clientId: join(ids),
                  branchId: join(split(d.branchId).filter((id) => ownBranches.has(id))),
                  departmentId: join(split(d.departmentId).filter((id) => allowed.has(id))),
                }
              })
            }
            emptyText="Nenhum cliente no período."
          />
          {branchFilterOptions(f, split(draft.clientId)).length > 0 ? (
            <PickerField
              label="Filiais"
              multiple
              options={branchFilterOptions(f, split(draft.clientId))}
              value={split(draft.branchId)}
              onChange={set("branchId")}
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
          {f && f.analysts.length > 0 ? (
            <PickerField
              label="Analistas"
              multiple
              options={f.analysts}
              value={split(draft.analystId)}
              onChange={set("analystId")}
            />
          ) : null}
          {f && f.requesters.length > 0 ? (
            <PickerField
              label="Solicitantes"
              multiple
              options={f.requesters}
              value={split(draft.requesterId)}
              onChange={set("requesterId")}
            />
          ) : null}
          {f && f.departments.length > 0 ? (
            <PickerField
              label="Setores"
              multiple
              options={departmentsForClients(f.departments, split(draft.clientId))}
              value={split(draft.departmentId)}
              onChange={set("departmentId")}
              emptyText="Nenhum setor dos clientes escolhidos."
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
          <View style={{ gap: spacing.sm }}>
            <FieldLabel label="Status" />
            <Row wrap gap={spacing.sm}>
              {statuses.map((st) => (
                <Chip
                  key={st}
                  label={statusLabel(st)}
                  color={statusColor(st)}
                  selected={split(draft.status).includes(st)}
                  onPress={() => toggle("status", st)}
                />
              ))}
            </Row>
          </View>
          {f && f.tags.length > 0 ? (
            <PickerField label="Tags" multiple options={f.tags} value={split(draft.tagId)} onChange={set("tagId")} />
          ) : null}
          <View style={{ gap: spacing.sm }}>
            <FieldLabel label="Data" />
            <Row gap={spacing.md} style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1 }}>
                <DateField
                  label="De"
                  value={draft.dateFrom ?? ""}
                  onChange={(v) => setDraft((d) => ({ ...d, dateFrom: v, dateTo: d.dateTo && d.dateTo < v ? v : (d.dateTo ?? v) }))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <DateField
                  label="Até"
                  value={draft.dateTo ?? ""}
                  onChange={(v) => setDraft((d) => ({ ...d, dateTo: v, dateFrom: d.dateFrom && d.dateFrom > v ? v : (d.dateFrom ?? v) }))}
                />
              </View>
            </Row>
            {draft.dateFrom ? (
              <Button
                compact
                variant="ghost"
                icon="close"
                title="Limpar data"
                onPress={() => setDraft((d) => ({ ...d, dateFrom: undefined, dateTo: undefined }))}
              />
            ) : null}
          </View>
          <MinDurationField
            value={Number(draft.minDuration) || 0}
            max={Math.max(MIN_DURATION_FLOOR_MAX, Math.ceil((f?.maxDurationMinutes ?? 0) / 60) * 60)}
            onChange={(minutes) => setDraft((d) => ({ ...d, minDuration: minutes > 0 ? String(minutes) : undefined }))}
          />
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

/** "Duração mínima" (the web slider): steps of 15 minutes up to max(8h, the longest demand). */
function MinDurationField({ value, max, onChange }: { value: number; max: number; onChange: (minutes: number) => void }) {
  const { colors } = useTheme()
  const current = Math.min(value, max)
  const step = (delta: number) => onChange(Math.max(0, Math.min(max, current + delta)))
  return (
    <View style={{ gap: spacing.sm }}>
      <FieldLabel label={`Duração mínima: ${formatDurationHours(current)}h`} />
      <Row gap={spacing.sm}>
        <IconButton icon="remove" label="Diminuir 15 minutos" onPress={() => step(-MIN_DURATION_STEP)} />
        <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" }}>
          <View style={{ width: `${(current / max) * 100}%`, height: "100%", backgroundColor: colors.primary }} />
        </View>
        <IconButton icon="add" label="Aumentar 15 minutos" onPress={() => step(MIN_DURATION_STEP)} />
      </Row>
      <Row wrap gap={spacing.sm}>
        {[0, 60, 120, 240, 480].filter((m) => m <= max).map((m) => (
          <Chip key={m} label={m ? `${m / 60}h` : "Qualquer"} selected={current === m} onPress={() => onChange(m)} />
        ))}
      </Row>
    </View>
  )
}

/** The web table footer: hours of the filtered list per client. */
function TotalsByClient({ totals }: { totals: ClientHours[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
      {totals.map((t) => (
        <Chip key={t.clientId} label={`${t.clientName}: ${formatHours(t.hours)}`} color={t.clientColor} />
      ))}
    </ScrollView>
  )
}

/** Bottom bar while selecting: count, select all, bulk edit / delete. */
function SelectionBar({
  count,
  allSelected,
  canUpdate,
  canDelete,
  onSelectAll,
  onEdit,
  onDelete,
  onCancel,
}: {
  count: number
  allSelected: boolean
  canUpdate: boolean
  canDelete: boolean
  onSelectAll: () => void
  onEdit: () => void
  onDelete: () => void
  onCancel: () => void
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View
      style={[
        styles.footer,
        { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: insets.bottom + spacing.md, gap: spacing.sm },
      ]}
    >
      <Row style={{ justifyContent: "space-between" }}>
        <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>
          {count} selecionada{count === 1 ? "" : "s"}
        </Text>
        <Row gap={spacing.lg}>
          <Pressable onPress={onSelectAll} hitSlop={10} accessibilityRole="button">
            <Text style={[font.body, { color: colors.primary }]}>{allSelected ? "Desmarcar todas" : "Selecionar todas"}</Text>
          </Pressable>
          <Pressable onPress={onCancel} hitSlop={10} accessibilityRole="button">
            <Text style={[font.body, { color: colors.primary }]}>Cancelar</Text>
          </Pressable>
        </Row>
      </Row>
      <Row gap={spacing.md}>
        {canUpdate ? (
          <Button title="Editar selecionados" icon="create-outline" style={{ flex: 1 }} disabled={!count} onPress={onEdit} />
        ) : null}
        {canDelete ? (
          <Button title="Excluir" icon="trash-outline" variant="danger" style={{ flex: canUpdate ? 0.7 : 1 }} disabled={!count} onPress={onDelete} />
        ) : null}
      </Row>
    </View>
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
