/** Period selector of the dashboard and demands (month with arrows; tap to pick or "Todos"). */
import { Ionicons } from "@expo/vector-icons"
import { useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"

import type { PeriodValue } from "@/api/hooks"
import { MONTH_NAMES, capitalize, monthKey } from "@/lib/format"
import { font, radius, spacing, useTheme } from "@/theme/theme"
import { MonthSheet } from "./datetime"
import { IconButton, tap } from "./ui"

export function periodLabel(period: PeriodValue): string {
  if (!period) return "Todos os períodos"
  if (!period.month) return `Ano de ${period.year}`
  return `${capitalize(MONTH_NAMES[period.month - 1])} de ${period.year}`
}

function shift(period: { year: number; month: number }, delta: number) {
  const index = period.year * 12 + (period.month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

export function PeriodBar({ value, onChange }: { value: PeriodValue; onChange: (value: PeriodValue) => void }) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  const monthly = value && value.month ? { year: value.year, month: value.month } : null
  return (
    <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <IconButton
        icon="chevron-back"
        label="Mês anterior"
        onPress={() => onChange(monthly ? shift(monthly, -1) : shift(currentMonth(), -1))}
      />
      <Pressable
        onPress={() => {
          tap()
          setOpen(true)
        }}
        style={styles.label}
        accessibilityRole="button"
        accessibilityLabel={`Período: ${periodLabel(value)}. Toque para alterar`}
      >
        <Ionicons name="calendar-outline" size={16} color={colors.primary} />
        <Text style={[font.body, { color: colors.text, fontWeight: "600" }]} numberOfLines={1}>
          {periodLabel(value)}
        </Text>
        <Ionicons name="chevron-down" size={14} color={colors.muted} />
      </Pressable>
      <IconButton
        icon="chevron-forward"
        label="Próximo mês"
        onPress={() => onChange(monthly ? shift(monthly, 1) : currentMonth())}
      />
      <MonthSheet
        visible={open}
        title="Período"
        value={monthly ? monthKey(monthly.year, monthly.month) : null}
        allowAll
        onClose={() => setOpen(false)}
        onChange={(key) => {
          if (!key) onChange(null)
          else onChange({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) })
        }}
      />
    </View>
  )
}

function currentMonth() {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
  },
  label: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 44,
  },
})
