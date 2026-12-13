/** One task, as a kanban card or a list row. */
import { Ionicons } from "@expo/vector-icons"
import { Pressable, Text, View } from "react-native"

import { Badge, Muted, Row } from "@/components/ui"
import { formatDate } from "@/lib/format"
import { priorityColor, priorityLabel } from "@/lib/labels"
import { font, radius, spacing, useTheme } from "@/theme/theme"

import { dateKey, hours, taskKey } from "./shared"
import type { Stage, TaskRow } from "./types"

export function TaskCard({
  task,
  code,
  today,
  stage,
  depth = 0,
  selected,
  onPress,
  onLongPress,
  onMenu,
}: {
  task: TaskRow
  code: string
  today: string
  stage?: Stage
  depth?: number
  selected?: boolean
  onPress: () => void
  onLongPress?: () => void
  onMenu?: () => void
}) {
  const { colors } = useTheme()
  const due = dateKey(task.dueDate)
  const closed = task.status === "DONE" || task.status === "CANCELLED"
  const late = !!due && due < today && !closed
  const extras = [
    task.checklistTotal ? `☑ ${task.checklistDone}/${task.checklistTotal}` : null,
    task.childCount ? `${task.childCount} subtarefa(s)` : null,
    task.commentCount ? `${task.commentCount} comentário(s)` : null,
    task.estimateHours || task.loggedMinutes
      ? `${hours(task.loggedMinutes, "minutes")}${task.estimateHours ? ` de ${hours(task.estimateHours)}` : ""}`
      : null,
  ].filter(Boolean)

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        marginLeft: Math.min(depth, 4) * spacing.lg,
        backgroundColor: colors.card,
        borderColor: selected ? colors.primary : colors.border,
        borderWidth: selected ? 2 : 1,
        borderLeftColor: priorityColor(task.priority),
        borderLeftWidth: 4,
        borderRadius: radius.md,
        padding: spacing.md,
        gap: 6,
        opacity: pressed ? 0.7 : 1,
      })}
      accessibilityRole="button"
    >
      <Row style={{ alignItems: "flex-start" }} gap={spacing.sm}>
        <View style={{ flex: 1, gap: 2 }}>
          <Muted style={{ fontSize: 11 }}>
            {taskKey(code, task.number)} · {priorityLabel(task.priority)}
          </Muted>
          <Text
            style={[font.body, { color: closed ? colors.muted : colors.text, textDecorationLine: task.status === "DONE" ? "line-through" : "none" }]}
          >
            {task.isMilestone ? "◆ " : ""}
            {task.title}
          </Text>
        </View>
        {onMenu ? (
          <Pressable onPress={onMenu} hitSlop={12} accessibilityLabel={`Ações de ${task.title}`}>
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </Row>
      <Row wrap gap={6}>
        {stage ? (
          <View>
            <Badge label={stage.name} color={stage.color} />
          </View>
        ) : null}
        {task.tags.map((tag) => (
          <View key={tag.id}>
            <Badge label={tag.name} color={tag.color} />
          </View>
        ))}
      </Row>
      <Row wrap gap={spacing.sm}>
        <Muted>{task.assignee?.name ?? "Sem responsável"}</Muted>
        {due ? (
          <Muted style={late ? { color: colors.error, fontWeight: "700" } : undefined}>Prazo {formatDate(due)}</Muted>
        ) : null}
        {extras.map((extra) => (
          <Muted key={extra}>{extra}</Muted>
        ))}
        <Muted>{task.status === "DONE" ? 100 : Math.min(99, Math.round(task.progress))}%</Muted>
      </Row>
    </Pressable>
  )
}
