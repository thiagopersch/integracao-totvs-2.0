/** Calendário: due (or start) dates on a month grid; tap a day for its tasks. */
import { router } from "expo-router"
import { useState } from "react"
import { Pressable, Text, View } from "react-native"

import { Button, Card, IconButton, Muted, Row, SegmentedControl } from "@/components/ui"
import { MONTH_NAMES, WEEKDAY_SHORT, addDaysYmd, capitalize, formatDate, weekdayOf } from "@/lib/format"
import { font, radius, spacing, useTheme, withAlpha } from "@/theme/theme"

import { RescheduleSheet } from "./reschedule-sheet"
import { byPriority, dateKey } from "./shared"
import { TaskCard } from "./task-card"
import type { TaskRow, Workspace } from "./types"

export function Calendar({ workspace, tasks }: { workspace: Workspace; tasks: TaskRow[] }) {
  const { colors } = useTheme()
  const { project, can, today } = workspace
  const [month, setMonth] = useState(today.slice(0, 7))
  const [by, setBy] = useState<"due" | "start">("due")
  const [day, setDay] = useState(today)
  const [editing, setEditing] = useState<TaskRow | null>(null)

  const dateOf = (t: TaskRow) => dateKey(by === "due" ? t.dueDate : t.startDate)
  const first = `${month}-01`
  const gridStart = addDaysYmd(first, -weekdayOf(first))
  const days = Array.from({ length: 42 }, (_, i) => addDaysYmd(gridStart, i))
  const [year, monthNumber] = month.split("-").map(Number)
  const shift = (delta: number) => {
    const total = year * 12 + (monthNumber - 1) + delta
    setMonth(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`)
  }
  const ofDay = tasks.filter((t) => dateOf(t) === day).sort(byPriority)
  const undated = tasks.filter((t) => !dateOf(t)).length

  return (
    <View style={{ gap: spacing.md }}>
      <SegmentedControl
        options={[
          { value: "due", label: "Por prazo" },
          { value: "start", label: "Por início" },
        ]}
        value={by}
        onChange={setBy}
      />
      <Card>
        <Row>
          <IconButton icon="chevron-back" label="Mês anterior" onPress={() => shift(-1)} />
          <Text style={[font.heading, { color: colors.text, flex: 1, textAlign: "center" }]}>
            {capitalize(MONTH_NAMES[monthNumber - 1])} {year}
          </Text>
          <IconButton icon="chevron-forward" label="Próximo mês" onPress={() => shift(1)} />
        </Row>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {WEEKDAY_SHORT.map((w) => (
            <Muted key={w} style={{ width: "14.28%", textAlign: "center", fontSize: 11 }}>
              {w}
            </Muted>
          ))}
          {days.map((key) => {
            const count = tasks.filter((t) => dateOf(t) === key)
            const late = by === "due" && key < today && count.some((t) => t.status !== "DONE" && t.status !== "CANCELLED")
            const selected = key === day
            return (
              <Pressable
                key={key}
                onPress={() => setDay(key)}
                style={{
                  width: "14.28%",
                  height: 44,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: radius.sm,
                  backgroundColor: selected ? withAlpha(colors.primary, 0.18) : "transparent",
                }}
                accessibilityLabel={`${formatDate(key)}, ${count.length} tarefa(s)`}
              >
                <Text
                  style={[
                    font.small,
                    { color: key.startsWith(month) ? colors.text : colors.subtle, fontWeight: key === today ? "800" : "400" },
                  ]}
                >
                  {Number(key.slice(8))}
                </Text>
                {count.length ? (
                  <Text style={[font.tiny, { color: late ? colors.error : colors.primary, fontWeight: "700" }]}>{count.length}</Text>
                ) : null}
              </Pressable>
            )
          })}
        </View>
      </Card>
      {undated ? (
        <Muted>
          {undated} tarefa(s) sem data de {by === "due" ? "prazo" : "início"} não aparecem no calendário.
        </Muted>
      ) : null}
      <Row>
        <Text style={[font.heading, { color: colors.text, flex: 1 }]}>{formatDate(day)}</Text>
        {can.createTask ? (
          <Button
            title="Nova tarefa"
            compact
            variant="secondary"
            icon="add"
            onPress={() =>
              router.push({
                pathname: "/projects/task-form",
                params: { projectId: project.id, ...(by === "due" ? { dueDate: day } : { startDate: day }) },
              })
            }
          />
        ) : null}
      </Row>
      {!ofDay.length ? <Muted>Nenhuma tarefa neste dia.</Muted> : null}
      {ofDay.map((task) => (
        <View key={task.id} style={{ gap: 4 }}>
          <TaskCard
            task={task}
            code={project.code}
            today={today}
            stage={project.stages.find((s) => s.id === task.stageId)}
            onPress={() => router.push({ pathname: "/projects/task", params: { projectId: project.id, id: task.id } })}
          />
          {can.updateTask ? <Button title="Mudar datas" variant="ghost" compact icon="calendar-outline" onPress={() => setEditing(task)} /> : null}
        </View>
      ))}
      {editing ? <RescheduleSheet projectId={project.id} task={editing} onClose={() => setEditing(null)} /> : null}
    </View>
  )
}
