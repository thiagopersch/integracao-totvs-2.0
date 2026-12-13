/** Propriedades complementares de Projetos e Tarefas: list, filters, ordering, activate and delete. */
import { Stack } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { ActivityIndicator, Alert, FlatList, RefreshControl, ScrollView, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcList, useRpcMutation } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Chip, EmptyState, ErrorState, Fab, IconButton, Muted, Row, SkeletonList, TextField, Body } from "@/components/ui"
import { ActionSheet, type Action } from "@/modules/projects/action-sheet"
import { FIELD_TYPE_LABELS, type CustomFieldDef } from "@/modules/projects/fields"
import { ENTITY_COLORS, ENTITY_LABELS, PropertyForm, type PropertyRow } from "@/modules/projects/property-form"
import type { ProjectOptions } from "@/modules/projects/types"
import { spacing, useTheme } from "@/theme/theme"

const SORTS = [
  ["position", "Ordem"],
  ["label", "Propriedade"],
  ["entity", "Entidade"],
  ["type", "Tipo"],
  ["required", "Obrigatório"],
  ["showInList", "Na listagem"],
  ["status", "Status"],
  ["createdAt", "Criação"],
] as const

type Filters = { entity: string; type: string; status: string }
const NO_FILTERS: Filters = { entity: "", type: "", status: "" }

export default function PropertiesScreen() {
  const { colors } = useTheme()
  const { can } = useSession()
  const toast = useToast()
  const canCreate = can("project_custom_fields", "create")
  const canUpdate = can("project_custom_fields", "update")
  const canDelete = can("project_custom_fields", "delete")
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [sort, setSort] = useState<{ field: string; direction: "asc" | "desc" }>({ field: "position", direction: "asc" })
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [draft, setDraft] = useState<Filters | null>(null)
  const [selection, setSelection] = useState<string[] | null>(null)
  const [menu, setMenu] = useState<PropertyRow | null>(null)
  const [editing, setEditing] = useState<PropertyRow | "new" | null>(null)
  const [ordering, setOrdering] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 350)
    return () => clearTimeout(timer)
  }, [search])

  const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
  const query = useRpcList<PropertyRow>("projects.fields", { search: debounced, sort, filters: activeFilters })
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data])
  // Only the user picker of the preview needs these; the list works without project access.
  const options = useRpc<ProjectOptions>("projects.options", [], { retry: false })
  const setStatus = useRpcMutation("projects.setFieldStatus")
  const remove = useRpcMutation("projects.deleteField")
  const bulkDelete = useRpcMutation<{ deletedCount?: number; blocked?: unknown[] }>("projects.bulkDeleteFields")
  const fail = (err: unknown) => toast(errorMessage(err), "error")
  const selecting = selection !== null
  const toggle = (id: string) => setSelection((ids) => (ids?.includes(id) ? ids.filter((x) => x !== id) : [...(ids ?? []), id]))

  const confirmDelete = (row: PropertyRow) =>
    Alert.alert("Excluir Propriedade", "Tem certeza que deseja excluir esta propriedade? Propriedades com valores preenchidos não podem ser excluídas — desative-as.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () => remove.mutate([row.id], { onSuccess: () => toast("Propriedade excluída com sucesso"), onError: fail }),
      },
    ])

  const confirmBulkDelete = () =>
    Alert.alert("Excluir propriedades", `Excluir ${selection?.length} propriedade(s)? As que têm valores preenchidos não são excluídas.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          bulkDelete.mutate([selection ?? []], {
            onSuccess: (r) => {
              const blocked = r.blocked?.length ?? 0
              toast(blocked ? `${blocked} propriedade(s) em uso não foram excluídas` : "Propriedades excluídas", blocked ? "error" : undefined)
              setSelection(null)
            },
            onError: fail,
          }),
      },
    ])

  const actions = (row: PropertyRow): Action[] => [
    ...(canUpdate
      ? ([
          { label: "Editar", icon: "pencil-outline", onPress: () => setEditing(row) },
          {
            label: row.status ? "Desativar" : "Ativar",
            icon: row.status ? "eye-off-outline" : "eye-outline",
            onPress: () =>
              setStatus.mutate([row.id, !row.status], {
                onSuccess: () => toast(row.status ? "Propriedade desativada" : "Propriedade ativada"),
                onError: fail,
              }),
          },
        ] satisfies Action[])
      : []),
    ...(canDelete ? ([{ label: "Excluir", icon: "trash-outline", destructive: true, onPress: () => confirmDelete(row) }] satisfies Action[]) : []),
  ]

  const header = (
    <View style={{ gap: spacing.sm }}>
      <Muted>Propriedades complementares de Projetos e Tarefas — criadas aqui, sem alterar o banco de dados.</Muted>
      <Row>
        <View style={{ flex: 1 }}>
          <TextField placeholder="Buscar propriedade" value={search} onChangeText={setSearch} autoCorrect={false} />
        </View>
        <IconButton icon="options-outline" label="Filtros" badge={Object.keys(activeFilters).length > 0} onPress={() => setDraft(filters)} />
        {canUpdate ? <IconButton icon="swap-vertical-outline" label="Ordenar propriedades" onPress={() => setOrdering(true)} /> : null}
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {SORTS.map(([field, name]) => {
          const active = sort.field === field
          return (
            <Chip
              key={field}
              label={active ? `${name} ${sort.direction === "asc" ? "↑" : "↓"}` : name}
              selected={active}
              onPress={() => setSort({ field, direction: active && sort.direction === "asc" ? "desc" : "asc" })}
            />
          )
        })}
      </ScrollView>
      {selecting ? (
        <Row wrap>
          <Button title="Cancelar" variant="ghost" compact onPress={() => setSelection(null)} />
          <Button title={`Excluir (${selection.length})`} variant="danger" compact disabled={!selection.length} loading={bulkDelete.isPending} onPress={confirmBulkDelete} />
        </Row>
      ) : null}
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: "Propriedades" }} />
      <FlatList
        data={items}
        keyExtractor={(row) => row.id}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 110 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void query.refetch()} />}
        onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
        ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator /> : undefined}
        ListEmptyComponent={
          query.isPending ? (
            <SkeletonList count={5} height={80} />
          ) : query.error ? (
            <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
          ) : (
            <EmptyState icon="options-outline" title="Nenhuma propriedade" message="Crie propriedades para complementar projetos e tarefas." />
          )
        }
        renderItem={({ item }) => (
          <Card
            onPress={selecting ? () => toggle(item.id) : canUpdate ? () => setEditing(item) : undefined}
            onLongPress={canDelete ? () => toggle(item.id) : undefined}
            style={selection?.includes(item.id) ? { borderColor: colors.primary, borderWidth: 2 } : undefined}
          >
            <Row style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body>
                  {item.label}
                  {item.required ? " *" : ""}
                </Body>
                {item.helpText ? <Muted>{item.helpText}</Muted> : null}
              </View>
              {!selecting && (canUpdate || canDelete) ? (
                <IconButton icon="ellipsis-horizontal" label={`Ações de ${item.label}`} onPress={() => setMenu(item)} />
              ) : null}
            </Row>
            <Row wrap gap={6}>
              <View>
                <Badge label={ENTITY_LABELS[item.entity]} color={ENTITY_COLORS[item.entity]} />
              </View>
              <View>
                <Badge label={item.status ? "Ativo" : "Inativo"} color={item.status ? "#22c55e" : "#6b7280"} />
              </View>
              {(item.options ?? []).slice(0, 4).map((o) => (
                <View key={o.id}>
                  <Badge label={o.label} color={o.color || "#6b7280"} />
                </View>
              ))}
              {(item.options?.length ?? 0) > 4 ? <Muted>+{item.options!.length - 4}</Muted> : null}
            </Row>
            <Muted style={{ fontSize: 12 }}>
              {FIELD_TYPE_LABELS[item.type]} · Na listagem: {item.showInList ? "Sim" : "Não"} · Em uso: {item.usageCount} registro(s) · Ordem {item.position + 1}
            </Muted>
          </Card>
        )}
      />
      {canCreate && !selecting ? <Fab label="Nova Propriedade" onPress={() => setEditing("new")} /> : null}
      <ActionSheet visible={!!menu} title={menu?.label ?? ""} onClose={() => setMenu(null)} actions={menu ? actions(menu) : []} />
      {editing ? (
        <PropertyForm row={editing === "new" ? null : editing} users={options.data?.users ?? []} onClose={() => setEditing(null)} />
      ) : null}
      {ordering ? <OrderSheet onClose={() => setOrdering(false)} /> : null}
      {draft ? (
        <SheetModal
          visible
          title="Filtros"
          onClose={() => setDraft(null)}
          onClear={() => {
            setFilters(NO_FILTERS)
            setDraft(null)
          }}
          onApply={() => {
            setFilters(draft)
            setDraft(null)
          }}
        >
          <PickerField
            label="Entidade"
            options={Object.entries(ENTITY_LABELS).map(([id, name]) => ({ id, name }))}
            value={draft.entity ? [draft.entity] : []}
            onChange={(ids) => setDraft({ ...draft, entity: ids[0] ?? "" })}
            placeholder="Todas"
            clearable
          />
          <PickerField
            label="Tipo"
            options={Object.entries(FIELD_TYPE_LABELS).map(([id, name]) => ({ id, name }))}
            value={draft.type ? [draft.type] : []}
            onChange={(ids) => setDraft({ ...draft, type: ids[0] ?? "" })}
            placeholder="Todos"
            clearable
          />
          <PickerField
            label="Status"
            options={[
              { id: "true", name: "Ativo" },
              { id: "false", name: "Inativo" },
            ]}
            value={draft.status ? [draft.status] : []}
            onChange={(ids) => setDraft({ ...draft, status: ids[0] ?? "" })}
            placeholder="Todos"
            clearable
          />
        </SheetModal>
      ) : null}
    </View>
  )
}

/** The web's drag-to-order dialog, with up/down buttons. */
function OrderSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const order = useRpc<Record<"PROJECT" | "TASK", CustomFieldDef[]>>("projects.fieldOrder")
  const save = useRpcMutation("projects.reorderFields")
  const [entity, setEntity] = useState<"PROJECT" | "TASK">("PROJECT")
  const [moved, setMoved] = useState<CustomFieldDef[] | null>(null)
  const items = moved ?? order.data?.[entity] ?? []
  const move = (index: number, by: -1 | 1) => {
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    setMoved(next)
  }

  return (
    <SheetModal
      visible
      title="Ordem das propriedades no formulário"
      onClose={onClose}
      applyLabel="Salvar ordem"
      applyLoading={save.isPending}
      applyDisabled={!items.length}
      onApply={() =>
        save.mutate([{ entity, ids: items.map((d) => d.id) }], {
          onSuccess: () => {
            toast("Ordem das propriedades salva")
            onClose()
          },
          onError: (err) => toast(errorMessage(err), "error"),
        })
      }
    >
      <PickerField
        label="Entidade"
        options={Object.entries(ENTITY_LABELS).map(([id, name]) => ({ id, name }))}
        value={[entity]}
        onChange={(ids) => {
          if (!ids[0]) return
          setEntity(ids[0] as "PROJECT" | "TASK")
          setMoved(null)
        }}
      />
      {order.isPending ? <SkeletonList count={3} height={40} /> : null}
      {order.data && !items.length ? <Muted>Nenhuma propriedade ativa para esta entidade.</Muted> : null}
      {items.map((d, i) => (
        <Row key={d.id}>
          <View style={{ flex: 1 }}>
            <Body>{d.label}</Body>
            <Muted>{FIELD_TYPE_LABELS[d.type]}</Muted>
          </View>
          {i ? <IconButton icon="arrow-up" label={`Subir ${d.label}`} onPress={() => move(i, -1)} /> : null}
          {i < items.length - 1 ? <IconButton icon="arrow-down" label={`Descer ${d.label}`} onPress={() => move(i, 1)} /> : null}
        </Row>
      ))}
    </SheetModal>
  )
}
