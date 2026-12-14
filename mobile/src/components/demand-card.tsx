/** One demand in a list: name, client, date/time, duration, status and priority. */
import { Ionicons } from "@expo/vector-icons"
import { memo } from "react"
import { Text, View } from "react-native"

import type { Demand } from "@/api/types"
import { capitalize, formatDateShort, formatMinutes } from "@/lib/format"
import { priorityColor, priorityLabel, statusColor, statusLabel } from "@/lib/labels"
import { font, spacing, useTheme } from "@/theme/theme"
import { Badge, Card, ColorDot, Muted, Row } from "./ui"

export const DemandCard = memo(function DemandCard({
  demand,
  onPress,
  onLongPress,
  selected,
}: {
  demand: Demand
  onPress: () => void
  /** Starts the selection of the list (bulk edit / delete). */
  onLongPress?: () => void
  /** Selection mode: undefined = off, else whether this demand is selected. */
  selected?: boolean
}) {
  const { colors } = useTheme()
  const time =
    demand.startTime && demand.endTime ? `${demand.startTime}–${demand.endTime}${demand.endDate ? " (+1)" : ""}` : null
  const analysts = demand.analysts.map((a) => a.name).join(", ")
  return (
    <Card
      onPress={onPress}
      onLongPress={onLongPress}
      accent={statusColor(demand.status)}
      style={[
        { paddingLeft: spacing.lg + 4 },
        selected ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft } : null,
      ]}
    >
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        {selected !== undefined ? (
          <Ionicons
            name={selected ? "checkmark-circle" : "ellipse-outline"}
            size={22}
            color={selected ? colors.primary : colors.subtle}
            accessibilityLabel={selected ? "Selecionada" : "Não selecionada"}
          />
        ) : null}
        <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={2}>
          {demand.name}
        </Text>
        <Text style={[font.body, { color: colors.primary, fontWeight: "700" }]}>
          {formatMinutes(demand.durationMinutes)}
        </Text>
      </Row>
      <Row gap={6}>
        <ColorDot color={demand.client.color} />
        <Muted numberOfLines={1} style={{ flex: 1 }}>
          {demand.client.name}
          {demand.branch ? ` · ${demand.branch.name}` : ""}
          {demand.project ? ` · ${demand.project.code}` : ""}
        </Muted>
      </Row>
      <Row gap={spacing.md} wrap>
        <Row gap={4}>
          <Ionicons name="calendar-outline" size={13} color={colors.muted} />
          <Muted>{capitalize(formatDateShort(demand.date))}</Muted>
        </Row>
        {time ? (
          <Row gap={4}>
            <Ionicons name="time-outline" size={13} color={colors.muted} />
            <Muted>{time}</Muted>
          </Row>
        ) : null}
        {demand.recurrence ? (
          <Ionicons name="repeat" size={14} color={colors.muted} accessibilityLabel="Repete" />
        ) : null}
      </Row>
      <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap", alignItems: "center" }}>
        <Badge label={statusLabel(demand.status)} color={statusColor(demand.status)} />
        <Badge label={priorityLabel(demand.priority)} color={priorityColor(demand.priority)} icon="flag" />
        {analysts ? (
          <Muted numberOfLines={1} style={{ flex: 1, minWidth: 80 }}>
            {analysts}
          </Muted>
        ) : null}
      </View>
    </Card>
  )
})
