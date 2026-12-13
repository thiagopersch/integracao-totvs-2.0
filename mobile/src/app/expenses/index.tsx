/** Despesas: the web /expenses list by month, with create / edit / delete when allowed. */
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
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"

import { errorMessage } from "@/api/client"
import { currentPeriod, useDeleteExpense, useExpenses, type PeriodValue } from "@/api/hooks"
import { useRpcMutation } from "@/api/rpc"
import type { Expense } from "@/api/types"
import { PeriodBar } from "@/components/period"
import { useToast } from "@/components/toast"
import { Button, Card, Chip, ColorDot, EmptyState, ErrorState, Fab, Muted, Row, SkeletonList } from "@/components/ui"
import { formatCurrency, formatMonthKey, monthKey } from "@/lib/format"
import { font, radius, spacing, useTheme } from "@/theme/theme"

/** The web table's sortable columns. */
const SORTS = [
  ["period", "Mês"],
  ["category", "Categoria"],
  ["description", "Descrição"],
  ["amount", "Valor"],
] as const

export default function ExpensesScreen() {
  const { colors } = useTheme()
  const toast = useToast()
  const [period, setPeriod] = useState<PeriodValue>(() => currentPeriod())
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const remove = useDeleteExpense()
  const [sort, setSort] = useState("period:desc")
  /** null = not selecting; else the selected expense ids. */
  const [selection, setSelection] = useState<string[] | null>(null)
  const bulkDelete = useRpcMutation<{ deletedCount: number; blocked: { id: string; reasons: string }[] }>(
    "expenses.bulkDelete",
    { invalidate: ["dashboard"] }
  )

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 350)
    return () => clearTimeout(timer)
  }, [search])

  // The API filters by one month ("YYYY-MM") or nothing.
  const periodKey = period && period.month ? monthKey(period.year, period.month) : null
  const query = useExpenses({ period: periodKey, search: debounced, sort })
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data])
  const can = query.data?.pages[0]?.can
  const total = query.data?.pages[0]?.meta.total
  const sum = items.reduce((acc, e) => acc + e.amount, 0)

  const selecting = selection !== null
  const selected = items.filter((e) => selection?.includes(e.id))

  /** Tap the sorted column again to invert, like the web table header. */
  const toggleSort = (field: string) => setSort((s) => (s === `${field}:desc` ? `${field}:asc` : `${field}:desc`))

  const toggle = (e: Expense) =>
    setSelection((ids) => (ids?.includes(e.id) ? ids.filter((id) => id !== e.id) : [...(ids ?? []), e.id]))

  const confirmBulkDelete = () =>
    Alert.alert(
      "Excluir despesas",
      `Excluir ${selected.length === 1 ? "a despesa selecionada" : `as ${selected.length} despesas selecionadas`}?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () =>
            bulkDelete.mutate([selected.map((e) => e.id)], {
              onSuccess: (result) => {
                toast(`${result.deletedCount} despesa(s) excluída(s)`)
                if (result.blocked.length) {
                  Alert.alert("Não excluídas", result.blocked.map((b) => b.reasons).join("\n"))
                }
                setSelection(null)
              },
              onError: (err) => toast(errorMessage(err), "error"),
            }),
        },
      ]
    )

  const refresh = async () => {
    setRefreshing(true)
    try {
      await query.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  // The API has no "get one expense": the form receives the row's data.
  const edit = (e: Expense) =>
    router.push({
      pathname: "/expenses/form",
      params: {
        id: e.id,
        category: e.category,
        description: e.description,
        amount: String(e.amount),
        period: e.period,
        clientId: e.clientId ?? "",
        projectId: e.projectId ?? "",
      },
    })

  const confirmDelete = (e: Expense) =>
    Alert.alert("Excluir despesa", `Excluir “${e.description}” (${formatCurrency(e.amount)})?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          remove.mutate(e.id, {
            onSuccess: () => toast("Despesa excluída"),
            onError: (err) => toast(errorMessage(err), "error"),
          }),
      },
    ])

  const onPress = (e: Expense) => {
    if (selecting) toggle(e)
    else if (can?.update) edit(e)
    else if (can?.delete) confirmDelete(e)
  }

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <View style={[styles.search, { backgroundColor: colors.input, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Buscar categoria ou descrição"
          placeholderTextColor={colors.subtle}
          style={[font.body, { flex: 1, color: colors.text, paddingVertical: Platform.OS === "ios" ? 11 : 7 }]}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Buscar despesas"
        />
        {search ? (
          <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityLabel="Limpar busca">
            <Ionicons name="close-circle" size={18} color={colors.subtle} />
          </Pressable>
        ) : null}
      </View>
      <PeriodBar value={periodKey ? period : null} onChange={setPeriod} />
      <Row gap={spacing.sm} style={{ flexWrap: "wrap" }}>
        {SORTS.map(([field, label]) => {
          const active = sort.startsWith(`${field}:`)
          return (
            <Chip
              key={field}
              label={active ? `${label} ${sort.endsWith(":asc") ? "↑" : "↓"}` : label}
              selected={active}
              onPress={() => toggleSort(field)}
            />
          )
        })}
      </Row>
      {total !== undefined && total > 0 ? (
        <Card style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Muted>{total === 1 ? "1 despesa" : `${total} despesas`}</Muted>
            {query.hasNextPage ? <Muted style={{ fontSize: 12 }}>Soma das {items.length} carregadas</Muted> : null}
          </View>
          <Text style={[font.title, { color: colors.text }]}>{formatCurrency(sum)}</Text>
        </Card>
      ) : null}
      {items.length && !selecting && (can?.update || can?.delete) ? (
        <Muted style={{ fontSize: 12 }}>
          {[can.update ? "Toque para editar" : null, can.delete ? "segure para selecionar" : null]
            .filter(Boolean)
            .join(" · ")}
        </Muted>
      ) : null}
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={query.isPending ? [] : items}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <ExpenseRow
            expense={item}
            selected={selecting ? selection.includes(item.id) : undefined}
            onPress={onPress}
            onLongPress={can?.delete ? toggle : undefined}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: selecting ? 160 : 120 }}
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
            <SkeletonList count={6} height={72} />
          ) : query.isError ? (
            <ErrorState
              message={errorMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : (
            <EmptyState
              icon="wallet-outline"
              title={search ? "Nenhuma despesa encontrada" : "Nenhuma despesa no período"}
              message={can?.create ? "Toque em “Nova” para lançar uma despesa." : undefined}
            />
          )
        }
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.primary} />
          ) : undefined
        }
      />
      {selecting ? (
        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <Row style={{ justifyContent: "space-between" }}>
            <Muted>
              {selected.length} selecionada{selected.length === 1 ? "" : "s"}
            </Muted>
            <Button
              title={selected.length === items.length ? "Desmarcar todas" : "Selecionar todas"}
              variant="ghost"
              compact
              onPress={() => setSelection(selected.length === items.length ? [] : items.map((e) => e.id))}
            />
            <Button title="Cancelar" variant="ghost" compact onPress={() => setSelection(null)} />
          </Row>
          <Button
            title="Excluir"
            icon="trash-outline"
            variant="danger"
            disabled={!selected.length}
            loading={bulkDelete.isPending}
            onPress={confirmBulkDelete}
          />
        </View>
      ) : can?.create ? (
        <Fab
          label="Nova"
          onPress={() => router.push({ pathname: "/expenses/form", params: periodKey ? { period: periodKey } : {} })}
        />
      ) : null}
    </View>
  )
}

const ExpenseRow = memo(function ExpenseRow({
  expense: e,
  selected,
  onPress,
  onLongPress,
}: {
  expense: Expense
  /** Only while selecting. */
  selected?: boolean
  onPress: (e: Expense) => void
  onLongPress?: (e: Expense) => void
}) {
  const { colors } = useTheme()
  return (
    <Card
      onPress={() => onPress(e)}
      onLongPress={onLongPress ? () => onLongPress(e) : undefined}
      style={{ paddingVertical: spacing.md }}
    >
      <Row style={{ alignItems: "flex-start" }} gap={spacing.md}>
        {selected !== undefined ? (
          <Ionicons
            name={selected ? "checkbox" : "square-outline"}
            size={22}
            color={selected ? colors.primary : colors.muted}
          />
        ) : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[font.body, { color: colors.text, fontWeight: "600" }]} numberOfLines={2}>
            {e.description}
          </Text>
          <Muted numberOfLines={1}>
            {e.category} · {formatMonthKey(e.period)}
          </Muted>
          <Row gap={6}>
            {e.client ? <ColorDot color={e.client.color} /> : null}
            <Muted numberOfLines={1}>{e.client ? e.client.name : "Despesa geral"}</Muted>
          </Row>
        </View>
        <Text style={[font.body, { color: colors.text, fontWeight: "700" }]}>{formatCurrency(e.amount)}</Text>
      </Row>
    </Card>
  )
})

const styles = StyleSheet.create({
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: spacing.sm,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
})
