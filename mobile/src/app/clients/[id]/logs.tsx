/**
 * Clientes › Logs do Inscrições e matrículas (components/rubeus-logs/client-stored-logs.tsx): logs
 * saved by "Análise de logs", the same filters (categoria, tipo, texto, duração), the detail of each
 * one and the filtered cleanup (permanent delete; needs clients:update).
 */
import { Stack, useLocalSearchParams } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { Alert, FlatList, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, useRpc, useRpcMutation } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Chip, EmptyState, ErrorState, Muted, Row, SkeletonList, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { LogDetailSheet, type Occurrence } from "@/modules/clients/errors"
import { font, spacing, useTheme } from "@/theme/theme"

const MAX_DURATION_S = 60
type Filters = { categories: string[]; type: "" | "error" | "info"; text: string; minS: number; maxS: number }
const EMPTY: Filters = { categories: [], type: "", text: "", minS: 0, maxS: MAX_DURATION_S }

type LogRow = {
  id: number
  description: string | null
  duration: number | null
  portal_title: string | null
  selective_process_title: string | null
  created_at: string
  categories_title: string | null
  categories_id: string | null
  log_type_id: number | null
  person_name: string | null
}
type StoredLogs = {
  success: boolean
  error?: string
  logs: { row: LogRow; hasDetail: boolean }[]
  categories: { id: string; title: string; count: number }[]
}

const isError = (typeId: number | null) => Number(typeId) === 1

/** components/rubeus-logs/log-filters.tsx → toStoreFilter */
const toStoreFilter = (f: Filters) => ({
  categoriesIds: f.categories.length ? f.categories : undefined,
  type: f.type || undefined,
  text: f.text.trim() || undefined,
  minDurationMs: f.minS > 0 ? f.minS * 1000 : undefined,
  maxDurationMs: f.maxS < MAX_DURATION_S ? f.maxS * 1000 : undefined,
})

/** components/rubeus-logs/log-filters.tsx → matches */
function matches(f: Filters, r: LogRow) {
  const text = f.text.trim().toLowerCase()
  const sec = (r.duration ?? 0) / 1000
  return (
    (!f.categories.length || (!!r.categories_id && f.categories.includes(r.categories_id))) &&
    (!f.type || (f.type === "error" ? isError(r.log_type_id) : !isError(r.log_type_id))) &&
    (!text || [r.description, r.categories_title, r.person_name].some((v) => v?.toLowerCase().includes(text))) &&
    sec >= f.minS &&
    (f.maxS >= MAX_DURATION_S || sec <= f.maxS)
  )
}

function FilterFields({
  value,
  onChange,
  categories,
}: {
  value: Filters
  onChange: (f: Filters) => void
  categories: { id: string; title: string; count: number }[]
}) {
  const num = (text: string, fallback: number) => {
    const n = Number(text.replace(",", "."))
    return Number.isFinite(n) ? Math.min(MAX_DURATION_S, Math.max(0, n)) : fallback
  }
  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ gap: spacing.sm }}>
        <Muted>Categoria</Muted>
        <Row wrap gap={spacing.sm}>
          {categories.map((c) => {
            const on = value.categories.includes(c.id)
            return (
              <Chip
                key={c.id}
                label={`${c.title} (${c.count})`}
                selected={on}
                onPress={() =>
                  onChange({
                    ...value,
                    categories: on ? value.categories.filter((x) => x !== c.id) : [...value.categories, c.id],
                  })
                }
              />
            )
          })}
        </Row>
      </View>
      <View style={{ gap: spacing.sm }}>
        <Muted>Tipo</Muted>
        <Row wrap gap={spacing.sm}>
          <Chip label="Todos" selected={!value.type} onPress={() => onChange({ ...value, type: "" })} />
          <Chip label="Erro" selected={value.type === "error"} onPress={() => onChange({ ...value, type: "error" })} />
          <Chip label="Info" selected={value.type === "info"} onPress={() => onChange({ ...value, type: "info" })} />
        </Row>
      </View>
      <TextField label="Erro (texto)" value={value.text} onChangeText={(text) => onChange({ ...value, text })} />
      <Row gap={spacing.md}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Duração mínima (s)"
            keyboardType="numeric"
            value={String(value.minS)}
            onChangeText={(t) => onChange({ ...value, minS: num(t, 0) })}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label={`Duração máxima (s, ${MAX_DURATION_S} = sem limite)`}
            keyboardType="numeric"
            value={String(value.maxS)}
            onChangeText={(t) => onChange({ ...value, maxS: num(t, MAX_DURATION_S) })}
          />
        </View>
      </Row>
    </View>
  )
}

export default function ClientLogsScreen() {
  const { colors } = useTheme()
  const toast = useToast()
  const { can } = useSession()
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>()
  const query = useRpc<StoredLogs>("clients.storedLogs", [id])
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [draft, setDraft] = useState<Filters>(EMPTY)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<Occurrence | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearFilters, setClearFilters] = useState<Filters>(EMPTY)
  const [clearCount, setClearCount] = useState<number | null>(null)
  const clear = useRpcMutation<{ success: boolean; count?: number; error?: string }>("clients.deleteStoredLogs")
  const canClear = can("clients", "update")

  // Preview of how many logs the cleanup deletes, refreshed as its filters change.
  useEffect(() => {
    if (!clearOpen) return
    let alive = true
    const timer = setTimeout(() => {
      setClearCount(null)
      rpc<{ success: boolean; count: number }>("clients.countStoredLogs", id, toStoreFilter(clearFilters))
        .then((res) => alive && setClearCount(res.success ? res.count : null))
        .catch(() => alive && setClearCount(null))
    }, 300)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [clearOpen, clearFilters, id])

  const rows = useMemo(() => {
    const text = search.trim().toLowerCase()
    return (query.data?.logs ?? []).filter(
      (l) =>
        matches(filters, l.row) &&
        (!text ||
          [l.row.description, l.row.person_name, l.row.portal_title, String(l.row.id)].some((v) =>
            v?.toLowerCase().includes(text)
          ))
    )
  }, [query.data, filters, search])
  const activeFilters = JSON.stringify(filters) !== JSON.stringify(EMPTY)
  const clearFiltered = JSON.stringify(clearFilters) !== JSON.stringify(EMPTY)

  if (query.isError) {
    return <ErrorState message="Não foi possível carregar os logs." onRetry={() => void query.refetch()} />
  }

  return (
    <>
      <Stack.Screen options={{ title: "Logs Inscrições e matrículas" }} />
      <FlatList
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        data={query.data ? rows : []}
        keyExtractor={(item) => String(item.row.id)}
        onRefresh={() => void query.refetch()}
        refreshing={query.isRefetching}
        ListHeaderComponent={
          <View style={{ gap: spacing.md }}>
            <Muted>Logs do Rubeus salvos pela Análise de logs{name ? ` para ${name}` : ""}.</Muted>
            <TextField label="Filtrar logs" value={search} onChangeText={setSearch} />
            <Row wrap gap={spacing.sm}>
              <Chip
                label={activeFilters ? "Filtros ativos" : "Filtros"}
                icon="filter"
                selected={activeFilters}
                onPress={() => {
                  setDraft(filters)
                  setFiltersOpen(true)
                }}
              />
              {activeFilters ? <Chip label="Limpar" icon="close" onPress={() => setFilters(EMPTY)} /> : null}
              {canClear ? (
                <Chip
                  label="Limpar logs"
                  icon="trash-outline"
                  onPress={() => {
                    setClearFilters(filters)
                    setClearOpen(true)
                  }}
                />
              ) : null}
            </Row>
            {query.data ? <Muted>{rows.length} log(s)</Muted> : <SkeletonList count={5} />}
          </View>
        }
        ListEmptyComponent={
          query.data ? <EmptyState icon="reader-outline" title="Nenhum log salvo para este cliente." /> : undefined
        }
        renderItem={({ item }) => (
          <Card onPress={() => setSelected({ ...item.row, hasDetail: item.hasDetail })} style={{ gap: 4 }}>
            <Row gap={spacing.sm} style={{ justifyContent: "space-between" }}>
              <Text style={[font.small, { color: colors.text, fontWeight: "600" }]}>
                #{item.row.id} · {formatDateTime(item.row.created_at)}
              </Text>
              <Badge
                label={isError(item.row.log_type_id) ? "Erro" : "Info"}
                color={isError(item.row.log_type_id) ? "#dc2626" : "#2563eb"}
              />
            </Row>
            <Text style={[font.small, { color: colors.text }]} numberOfLines={3}>
              {item.row.description || "-"}
            </Text>
            <Muted numberOfLines={2}>
              {[
                item.row.categories_title,
                item.row.portal_title,
                item.row.selective_process_title,
                item.row.person_name,
              ]
                .filter(Boolean)
                .join(" · ") || "-"}
              {item.row.duration != null ? ` · ${(item.row.duration / 1000).toLocaleString("pt-BR")}s` : ""}
            </Muted>
          </Card>
        )}
      />
      <SheetModal
        visible={filtersOpen}
        title="Filtros"
        onClose={() => setFiltersOpen(false)}
        onClear={() => setDraft(EMPTY)}
        onApply={() => {
          setFilters(draft)
          setFiltersOpen(false)
        }}
      >
        <FilterFields value={draft} onChange={setDraft} categories={query.data?.categories ?? []} />
      </SheetModal>
      <SheetModal
        visible={clearOpen}
        title="Limpar logs do cliente"
        onClose={() => !clear.isPending && setClearOpen(false)}
      >
        <View style={{ gap: spacing.lg }}>
          <Muted>
            Exclui definitivamente do banco os logs salvos que atendem aos filtros abaixo. Sem filtros, todos os logs do
            cliente são excluídos.
          </Muted>
          <FilterFields value={clearFilters} onChange={setClearFilters} categories={query.data?.categories ?? []} />
          <Text style={[font.body, { color: colors.text }]}>
            {clearCount === null
              ? "Contando logs..."
              : `${clearCount} log(s) ${clearFiltered ? "atendem aos filtros e" : "do cliente"} serão excluídos. Essa ação não pode ser desfeita.`}
          </Text>
          <Button
            title={`Excluir ${clearCount ?? ""} log(s)`}
            icon="trash-outline"
            variant="danger"
            loading={clear.isPending}
            disabled={!clearCount}
            onPress={() =>
              Alert.alert(
                "Excluir definitivamente?",
                `${clearCount} log(s) serão apagados. Essa ação não pode ser desfeita.`,
                [
                  { text: "Cancelar", style: "cancel" },
                  {
                    text: "Excluir",
                    style: "destructive",
                    onPress: () =>
                      clear.mutate([id, toStoreFilter(clearFilters)], {
                        onSuccess: (res) => {
                          if (!res.success) return toast(res.error ?? "Falha ao excluir", "error")
                          toast(`${res.count} log(s) excluído(s) do cliente`)
                          setClearOpen(false)
                        },
                        onError: (error) => toast(errorMessage(error), "error"),
                      }),
                  },
                ]
              )
            }
          />
        </View>
      </SheetModal>
      <LogDetailSheet clientId={id} log={selected} onClose={() => setSelected(null)} />
    </>
  )
}
