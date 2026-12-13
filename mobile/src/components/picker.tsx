/**
 * Option picker in a sheet: search (accent-insensitive), single choice (tap = done) or multiple
 * choice (checkboxes + Concluir). Used by the demand form, the filters and the expense form.
 */
import { Ionicons } from "@expo/vector-icons"
import { useMemo, useState } from "react"
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { font, radius, spacing, useTheme } from "@/theme/theme"
import { Button, Chip, ColorDot, Muted, Row, SelectField, tap } from "./ui"

export type PickerOption = { id: string; name: string; color?: string; subtitle?: string; inactive?: boolean }

export function normalizeSearch(text: string): string {
  let value = text.toLowerCase()
  try {
    value = value.normalize("NFD").replace(/[̀-ͯ]/g, "")
  } catch {
    // normalize() unavailable: compare without removing accents.
  }
  return value.trim()
}

type SheetProps = {
  visible: boolean
  title: string
  options: PickerOption[]
  selected: string[]
  multiple?: boolean
  onClose: () => void
  onChange: (ids: string[]) => void
  emptyText?: string
  /** Shows "Nenhum" (single choice) to clear the value. */
  allowNone?: boolean
  noneLabel?: string
  /** The options come filtered from the server for this text (no local filtering). */
  onSearch?: (text: string) => void
}

export function PickerSheet({
  visible,
  title,
  options,
  selected,
  multiple,
  onClose,
  onChange,
  emptyText,
  allowNone,
  noneLabel = "Nenhum",
  onSearch,
}: SheetProps) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const [search, setSearch] = useState("")
  const [draft, setDraft] = useState<string[]>(selected)

  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) {
      setDraft(selected)
      setSearch("")
      onSearch?.("")
    }
  }

  const filtered = useMemo(() => {
    const term = onSearch ? "" : normalizeSearch(search)
    const list = term ? options.filter((o) => normalizeSearch(`${o.name} ${o.subtitle ?? ""}`).includes(term)) : options
    // Inactive options only show when already selected (kept on an old record).
    return list.filter((o) => !o.inactive || selected.includes(o.id))
  }, [options, search, selected, onSearch])

  const showSearch = !!onSearch || options.length > 7

  const toggle = (id: string) => {
    tap()
    if (!multiple) {
      onChange([id])
      onClose()
      return
    }
    setDraft((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : undefined}
      onRequestClose={onClose}
      statusBarTranslucent={Platform.OS === "android"}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === "android" ? insets.top : 0 }}
      >
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Fechar"
            style={styles.headerSide}
          >
            <Text style={[font.body, { color: colors.primary }]}>{multiple ? "Cancelar" : "Fechar"}</Text>
          </Pressable>
          <Text style={[font.heading, { color: colors.text, flex: 1, textAlign: "center" }]} numberOfLines={1}>
            {title}
          </Text>
          <View style={[styles.headerSide, { alignItems: "flex-end" }]}>
            {multiple && draft.length > 0 ? (
              <Pressable onPress={() => setDraft([])} hitSlop={10} accessibilityRole="button">
                <Text style={[font.body, { color: colors.primary }]}>Limpar</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {showSearch ? (
          <View style={[styles.search, { backgroundColor: colors.input, borderColor: colors.border }]}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              value={search}
              onChangeText={(text) => {
                setSearch(text)
                onSearch?.(text)
              }}
              placeholder="Buscar"
              placeholderTextColor={colors.subtle}
              style={[font.body, { flex: 1, color: colors.text, paddingVertical: Platform.OS === "ios" ? 10 : 6 }]}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="while-editing"
              accessibilityLabel="Buscar opção"
            />
          </View>
        ) : null}

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: multiple ? 100 : insets.bottom + spacing.lg }}
          ListHeaderComponent={
            allowNone && !multiple && !search ? (
              <OptionRow
                name={noneLabel}
                muted
                checked={selected.length === 0}
                onPress={() => {
                  onChange([])
                  onClose()
                }}
              />
            ) : undefined
          }
          ListEmptyComponent={
            <View style={{ padding: spacing.xl, alignItems: "center" }}>
              <Muted style={{ fontSize: 14, textAlign: "center" }}>
                {search ? "Nenhum resultado para a busca." : (emptyText ?? "Nenhuma opção disponível.")}
              </Muted>
            </View>
          }
          renderItem={({ item }) => (
            <OptionRow
              name={item.name}
              subtitle={item.inactive ? `${item.subtitle ? `${item.subtitle} · ` : ""}Inativo` : item.subtitle}
              color={item.color}
              checked={(multiple ? draft : selected).includes(item.id)}
              multiple={multiple}
              onPress={() => toggle(item.id)}
            />
          )}
        />

        {multiple ? (
          <View
            style={[
              styles.footer,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.border,
                paddingBottom: insets.bottom + spacing.md,
              },
            ]}
          >
            <Button
              title={draft.length ? `Concluir (${draft.length})` : "Concluir"}
              onPress={() => {
                onChange(draft)
                onClose()
              }}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  )
}

function OptionRow({
  name,
  subtitle,
  color,
  checked,
  multiple,
  muted,
  onPress,
}: {
  name: string
  subtitle?: string
  color?: string
  checked: boolean
  multiple?: boolean
  muted?: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: colors.primarySoft }}
      accessibilityRole={multiple ? "checkbox" : "radio"}
      accessibilityState={{ checked }}
      style={({ pressed }) => [
        styles.option,
        { borderBottomColor: colors.border },
        pressed && Platform.OS === "ios" && { backgroundColor: colors.primarySoft },
      ]}
    >
      {color ? <ColorDot color={color} size={12} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[font.body, { color: muted ? colors.muted : colors.text, fontWeight: checked ? "600" : "400" }]}>
          {name}
        </Text>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {multiple ? (
        <View
          style={[
            styles.checkbox,
            {
              borderColor: checked ? colors.primary : colors.subtle,
              backgroundColor: checked ? colors.primary : "transparent",
            },
          ]}
        >
          {checked ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
        </View>
      ) : checked ? (
        <Ionicons name="checkmark" size={22} color={colors.primary} />
      ) : null}
    </Pressable>
  )
}

type FieldProps = {
  label: string
  options: PickerOption[]
  value: string[]
  onChange: (ids: string[]) => void
  multiple?: boolean
  placeholder?: string
  error?: string
  required?: boolean
  disabled?: boolean
  hint?: string
  emptyText?: string
  clearable?: boolean
  allowNone?: boolean
  noneLabel?: string
  onSearch?: (text: string) => void
}

/** A form field showing the selection (chips when multiple) that opens the picker. */
export function PickerField({
  label,
  options,
  value,
  onChange,
  multiple,
  placeholder,
  error,
  required,
  disabled,
  hint,
  emptyText,
  clearable,
  allowNone,
  noneLabel,
  onSearch,
}: FieldProps) {
  const [open, setOpen] = useState(false)
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options])
  const chosen = value.map((id) => byId.get(id)).filter((o): o is PickerOption => !!o)

  const display =
    chosen.length === 0 ? undefined : multiple ? (
      <Row wrap gap={6}>
        {chosen.map((o) => (
          <Chip
            key={o.id}
            label={o.name}
            color={o.color}
            onRemove={disabled ? undefined : () => onChange(value.filter((id) => id !== o.id))}
          />
        ))}
      </Row>
    ) : (
      <Row gap={8}>
        {chosen[0].color ? <ColorDot color={chosen[0].color} /> : null}
        <SelectedName name={chosen[0].name} />
      </Row>
    )

  return (
    <>
      <SelectField
        label={label}
        value={display}
        placeholder={placeholder ?? (multiple ? "Selecionar um ou mais" : "Selecionar")}
        onPress={() => setOpen(true)}
        error={error}
        required={required}
        disabled={disabled}
        hint={hint}
        onClear={clearable && !multiple ? () => onChange([]) : undefined}
      />
      <PickerSheet
        visible={open}
        title={label}
        options={options}
        selected={value}
        multiple={multiple}
        onClose={() => setOpen(false)}
        onChange={onChange}
        emptyText={emptyText}
        allowNone={allowNone}
        noneLabel={noneLabel}
        onSearch={onSearch}
      />
    </>
  )
}

function SelectedName({ name }: { name: string }) {
  const { colors } = useTheme()
  return (
    <Text style={[font.body, { color: colors.text, flex: 1 }]} numberOfLines={1}>
      {name}
    </Text>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  headerSide: { width: 80, justifyContent: "center" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    margin: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 54,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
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
