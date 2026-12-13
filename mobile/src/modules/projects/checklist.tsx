/** Task checklist: up to 3 levels; add, edit, check, indent, reorder and remove (keeping sub-items). */
import { Ionicons } from "@expo/vector-icons"
import { useState } from "react"
import { Alert, Pressable, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Button, IconButton, Muted, ProgressBar, Row, TextField } from "@/components/ui"
import { uuid } from "@/lib/ids"
import { font, spacing, useTheme } from "@/theme/theme"

import { ActionSheet, type Action } from "./action-sheet"
import { CHECKLIST_MAX_DEPTH, flattenChecklist, indentItem, moveSibling, outdentItem, toLayout } from "./shared"
import type { ChecklistItem } from "./types"

type FlatItem = ChecklistItem & { depth: number }

const subtreeEnd = (rows: FlatItem[], index: number) => {
  let end = index + 1
  while (end < rows.length && rows[end].depth > rows[index].depth) end++
  return end
}

export function Checklist({
  projectId,
  taskId,
  items,
  readOnly,
}: {
  projectId: string
  taskId: string
  items: ChecklistItem[]
  readOnly: boolean
}) {
  const { colors } = useTheme()
  const toast = useToast()
  const add = useRpcMutation("projects.addChecklistItem")
  const update = useRpcMutation("projects.updateChecklistItem")
  const remove = useRpcMutation("projects.deleteChecklistItem")
  const reorder = useRpcMutation("projects.reorderChecklist")
  const [title, setTitle] = useState("")
  const [parent, setParent] = useState<FlatItem | null>(null)
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null)
  const [menu, setMenu] = useState<FlatItem | null>(null)
  const rows = flattenChecklist(items)
  const done = rows.filter((r) => r.done).length
  const fail = (err: unknown) => toast(errorMessage(err), "error")

  const submit = () => {
    const value = title.trim()
    if (!value) return
    const item = { id: uuid(), parentId: parent?.id ?? null, title: value, done: false, position: rows.length, depth: 0 }
    const at = parent ? rows.findIndex((r) => r.id === parent.id) : -1
    const next = [...rows]
    if (at < 0) next.push(item)
    else next.splice(subtreeEnd(rows, at), 0, { ...item, depth: Math.min(rows[at].depth + 1, CHECKLIST_MAX_DEPTH) })
    add.mutate([projectId, taskId, { id: item.id, title: value }, toLayout(next)], {
      onSuccess: () => {
        setTitle("")
        setParent(null)
      },
      onError: fail,
    })
  }

  const saveTitle = () => {
    const value = editing?.title.trim()
    if (!editing || !value) return setEditing(null)
    update.mutate([projectId, editing.id, { title: value }], { onSuccess: () => setEditing(null), onError: fail })
  }

  const applyLayout = (next: FlatItem[]) => {
    if (next !== rows) reorder.mutate([projectId, taskId, toLayout(next)], { onError: fail })
  }

  const confirmRemove = (item: FlatItem) => {
    const run = (keepChildren: boolean) => remove.mutate([projectId, item.id, keepChildren], { onError: fail })
    const hasChildren = rows.some((r) => r.parentId === item.id)
    if (!hasChildren) return run(false)
    Alert.alert("Remover item", `"${item.title}" tem subitens.`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Manter subitens", onPress: () => run(true) },
      { text: "Remover tudo", style: "destructive", onPress: () => run(false) },
    ])
  }

  const actions = (item: FlatItem): Action[] => [
    { label: "Editar", icon: "pencil-outline", onPress: () => setEditing({ id: item.id, title: item.title }) },
    ...(item.depth < CHECKLIST_MAX_DEPTH
      ? [{ label: "Adicionar subitem", icon: "add" as const, onPress: () => setParent(item) }]
      : []),
    { label: "Recuar (virar subitem)", icon: "arrow-forward", onPress: () => applyLayout(indentItem(rows, item.id)) },
    { label: "Avançar um nível", icon: "arrow-back", onPress: () => applyLayout(outdentItem(rows, item.id)) },
    { label: "Subir", icon: "arrow-up", onPress: () => applyLayout(moveSibling(rows, item.id, -1)) },
    { label: "Descer", icon: "arrow-down", onPress: () => applyLayout(moveSibling(rows, item.id, 1)) },
    { label: "Remover", icon: "trash-outline", destructive: true, onPress: () => confirmRemove(item) },
  ]

  return (
    <View style={{ gap: spacing.sm }}>
      {rows.length ? (
        <>
          <Muted>
            {done}/{rows.length} concluídos
          </Muted>
          <ProgressBar value={(done / rows.length) * 100} />
        </>
      ) : null}
      {rows.map((item) =>
        editing?.id === item.id ? (
          <Row key={item.id}>
            <View style={{ flex: 1 }}>
              <TextField value={editing.title} onChangeText={(t) => setEditing({ id: item.id, title: t })} onSubmitEditing={saveTitle} autoFocus />
            </View>
            <IconButton icon="checkmark" label="Salvar item" onPress={saveTitle} />
          </Row>
        ) : (
          <Row key={item.id} style={{ marginLeft: item.depth * spacing.lg }} gap={spacing.sm}>
            <Pressable
              hitSlop={10}
              disabled={readOnly || update.isPending}
              onPress={() => update.mutate([projectId, item.id, { done: !item.done }], { onError: fail })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.done }}
              accessibilityLabel={item.title}
            >
              <Ionicons name={item.done ? "checkbox" : "square-outline"} size={22} color={item.done ? colors.primary : colors.muted} />
            </Pressable>
            <Text
              style={[font.body, { flex: 1, color: item.done ? colors.muted : colors.text, textDecorationLine: item.done ? "line-through" : "none" }]}
            >
              {item.title}
            </Text>
            {readOnly ? null : <IconButton icon="ellipsis-horizontal" label={`Ações de ${item.title}`} onPress={() => setMenu(item)} />}
          </Row>
        )
      )}
      {!rows.length && readOnly ? <Muted>Sem itens.</Muted> : null}
      {readOnly ? null : (
        <>
          {parent ? (
            <Row>
              <Muted style={{ flex: 1 }}>Subitem de “{parent.title}”</Muted>
              <IconButton icon="close" label="Adicionar no nível principal" onPress={() => setParent(null)} />
            </Row>
          ) : null}
          <Row>
            <View style={{ flex: 1 }}>
              <TextField placeholder="Novo item" value={title} onChangeText={setTitle} onSubmitEditing={submit} returnKeyType="done" />
            </View>
            <Button title="Adicionar" compact variant="secondary" disabled={!title.trim()} loading={add.isPending} onPress={submit} />
          </Row>
        </>
      )}
      <ActionSheet visible={!!menu} title={menu?.title ?? ""} onClose={() => setMenu(null)} actions={menu ? actions(menu) : []} />
    </View>
  )
}
