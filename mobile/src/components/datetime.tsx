/**
 * Date ("YYYY-MM-DD"), time ("HH:mm", 24h) and month ("YYYY-MM") fields. Android opens the system
 * dialog; iOS shows the native picker in a bottom sheet with Cancelar/Concluir.
 */
import { Ionicons } from "@expo/vector-icons"
import RNDateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker"
import { useState } from "react"
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import {
  MONTH_SHORT,
  capitalize,
  formatDateShort,
  formatMonthKey,
  localDateToYmd,
  monthKey,
  pad2,
  ymdToLocalDate,
} from "@/lib/format"
import { font, radius, spacing, useTheme } from "@/theme/theme"
import { Button, IconButton, Row, SelectField } from "./ui"

function timeToDate(time: string): Date {
  const [h, m] = /^\d{2}:\d{2}$/.test(time) ? time.split(":").map(Number) : [9, 0]
  const date = new Date()
  date.setHours(h, m, 0, 0)
  return date
}

function dateToTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

type Mode = "date" | "time"

function useNativePicker() {
  const [iosState, setIosState] = useState<{ mode: Mode; value: Date; onDone: (d: Date) => void } | null>(null)

  const open = (mode: Mode, value: Date, onDone: (d: Date) => void) => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value,
        mode,
        is24Hour: true,
        onValueChange: (_event, date) => {
          if (date) onDone(date)
        },
      })
      return
    }
    setIosState({ mode, value, onDone })
  }

  return { open, iosState, close: () => setIosState(null) }
}

function IOSPickerSheet({
  state,
  onClose,
  title,
}: {
  state: { mode: Mode; value: Date; onDone: (d: Date) => void } | null
  onClose: () => void
  title: string
}) {
  const { colors, dark } = useTheme()
  const insets = useSafeAreaInsets()
  const [draft, setDraft] = useState<Date | null>(null)
  const value = draft ?? state?.value ?? new Date()
  const close = () => {
    setDraft(null)
    onClose()
  }
  return (
    <Modal visible={!!state} transparent animationType="fade" onRequestClose={close}>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        onPress={close}
        accessibilityLabel="Fechar"
      />
      <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + spacing.md }]}>
        <Row style={{ justifyContent: "space-between" }}>
          <Pressable onPress={close} hitSlop={10} accessibilityRole="button">
            <Text style={[font.body, { color: colors.primary }]}>Cancelar</Text>
          </Pressable>
          <Text style={[font.heading, { color: colors.text }]}>{title}</Text>
          <Pressable
            onPress={() => {
              state?.onDone(value)
              close()
            }}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={[font.body, { color: colors.primary, fontWeight: "700" }]}>Concluir</Text>
          </Pressable>
        </Row>
        {state ? (
          <RNDateTimePicker
            value={value}
            mode={state.mode}
            display={state.mode === "date" ? "inline" : "spinner"}
            locale="pt-BR"
            is24Hour
            themeVariant={dark ? "dark" : "light"}
            accentColor={colors.primary}
            textColor={colors.text}
            onValueChange={(_event, date) => setDraft(date)}
            style={{ alignSelf: "stretch" }}
          />
        ) : null}
      </View>
    </Modal>
  )
}

type DateFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  required?: boolean
  disabled?: boolean
  hint?: string
}

export function DateField({ label, value, onChange, error, required, disabled, hint }: DateFieldProps) {
  const picker = useNativePicker()
  return (
    <>
      <SelectField
        label={label}
        icon="calendar-outline"
        value={value ? capitalize(formatDateShort(value)) : undefined}
        placeholder="Selecionar data"
        onPress={() =>
          picker.open("date", value ? ymdToLocalDate(value) : new Date(), (d) => onChange(localDateToYmd(d)))
        }
        error={error}
        required={required}
        disabled={disabled}
        hint={hint}
      />
      <IOSPickerSheet state={picker.iosState} onClose={picker.close} title={label} />
    </>
  )
}

export function TimeField({ label, value, onChange, error, required, disabled }: DateFieldProps) {
  const picker = useNativePicker()
  return (
    <>
      <SelectField
        label={label}
        icon="time-outline"
        value={value || undefined}
        placeholder="--:--"
        onPress={() => picker.open("time", timeToDate(value), (d) => onChange(dateToTime(d)))}
        error={error}
        required={required}
        disabled={disabled}
      />
      <IOSPickerSheet state={picker.iosState} onClose={picker.close} title={label} />
    </>
  )
}

/** Month picker ("YYYY-MM"): year arrows + 12 months. */
export function MonthField({
  label,
  value,
  onChange,
  error,
  required,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  required?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <SelectField
        label={label}
        icon="calendar-outline"
        value={value ? formatMonthKey(value) : undefined}
        placeholder="Selecionar mês"
        onPress={() => setOpen(true)}
        error={error}
        required={required}
      />
      <MonthSheet
        visible={open}
        value={value}
        onClose={() => setOpen(false)}
        onChange={(v) => v && onChange(v)}
        title={label}
      />
    </>
  )
}

export function MonthSheet({
  visible,
  value,
  onClose,
  onChange,
  title,
  allowAll,
}: {
  visible: boolean
  value: string | null
  onClose: () => void
  onChange: (v: string | null) => void
  title: string
  allowAll?: boolean
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const now = new Date()
  const initialYear = value ? Number(value.slice(0, 4)) : now.getFullYear()
  const [year, setYear] = useState(initialYear)
  const selected = value ?? ""

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={() => setYear(initialYear)}
    >
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        onPress={onClose}
        accessibilityLabel="Fechar"
      />
      <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + spacing.lg }]}>
        <Text style={[font.heading, { color: colors.text, textAlign: "center" }]}>{title}</Text>
        <Row style={{ justifyContent: "space-between" }}>
          <IconButton icon="chevron-back" label="Ano anterior" onPress={() => setYear((y) => y - 1)} />
          <Text style={[font.title, { color: colors.text }]}>{year}</Text>
          <IconButton icon="chevron-forward" label="Próximo ano" onPress={() => setYear((y) => y + 1)} />
        </Row>
        <View style={styles.grid}>
          {MONTH_SHORT.map((name, index) => {
            const key = monthKey(year, index + 1)
            const active = key === selected
            return (
              <Pressable
                key={key}
                onPress={() => {
                  onChange(key)
                  onClose()
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.month,
                  {
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.primary : pressed ? colors.primarySoft : "transparent",
                  },
                ]}
              >
                <Text
                  style={[
                    font.body,
                    { color: active ? colors.onPrimary : colors.text, fontWeight: active ? "700" : "400" },
                  ]}
                >
                  {capitalize(name)}
                </Text>
              </Pressable>
            )
          })}
        </View>
        {allowAll ? (
          <Button
            title="Todos os meses"
            variant="secondary"
            icon="infinite-outline"
            onPress={() => {
              onChange(null)
              onClose()
            }}
          />
        ) : null}
        <Row gap={6} style={{ justifyContent: "center" }}>
          <Ionicons name="information-circle-outline" size={14} color={colors.subtle} />
          <Text style={[font.tiny, { color: colors.subtle }]}>Toque em um mês para escolher</Text>
        </Row>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "space-between" },
  month: {
    width: "31%",
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
})
