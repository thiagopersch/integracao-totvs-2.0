/**
 * Building blocks of the screens, themed like the web app. Touch targets are at least 44pt, every
 * pressable gives visual feedback, and texts scale with the system font size.
 */
import { Ionicons } from "@expo/vector-icons"
import * as Haptics from "expo-haptics"
import { forwardRef, useEffect, useState, type ComponentProps, type ReactNode } from "react"
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { initials } from "@/lib/format"
import { font, radius, spacing, useTheme, withAlpha } from "@/theme/theme"

export type IconName = ComponentProps<typeof Ionicons>["name"]

export function tap() {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => undefined)
}

// ---------- Layout ----------

type ScreenProps = {
  children: ReactNode
  /** Pull-to-refresh. */
  refreshing?: boolean
  onRefresh?: () => void
  /** Extra space at the bottom (FAB / sticky footer). */
  bottomInset?: number
  contentStyle?: StyleProp<ViewStyle>
  keyboard?: boolean
}

export function Screen({
  children,
  refreshing = false,
  onRefresh,
  bottomInset = 0,
  contentStyle,
  keyboard,
}: ScreenProps) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[
        { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl + insets.bottom + bottomInset },
        contentStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={keyboard ? "interactive" : "on-drag"}
      automaticallyAdjustKeyboardInsets={keyboard}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  )
}

export function Card({
  children,
  onPress,
  onLongPress,
  style,
  accent,
}: {
  children: ReactNode
  onPress?: () => void
  onLongPress?: () => void
  style?: StyleProp<ViewStyle>
  accent?: string
}) {
  const { colors } = useTheme()
  const base: ViewStyle = {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
    overflow: "hidden",
  }
  const content = (
    <>
      {accent ? <View style={[styles.accent, { backgroundColor: accent }]} /> : null}
      {children}
    </>
  )
  if (!onPress && !onLongPress) return <View style={[base, style]}>{content}</View>
  return (
    <Pressable
      onPress={onPress}
      onLongPress={
        onLongPress
          ? () => {
              tap()
              onLongPress()
            }
          : undefined
      }
      android_ripple={{ color: colors.primarySoft }}
      style={({ pressed }) => [base, style, pressed && Platform.OS === "ios" && { opacity: 0.7 }]}
      accessibilityRole="button"
    >
      {content}
    </Pressable>
  )
}

export function Row({
  children,
  gap = spacing.sm,
  style,
  wrap,
}: {
  children: ReactNode
  gap?: number
  style?: StyleProp<ViewStyle>
  wrap?: boolean
}) {
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap, flexWrap: wrap ? "wrap" : "nowrap" }, style]}>
      {children}
    </View>
  )
}

export function Divider() {
  const { colors } = useTheme()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
}

// ---------- Text ----------

type TextProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; selectable?: boolean }

export function Title({ children, style, numberOfLines }: TextProps) {
  const { colors } = useTheme()
  return (
    <Text style={[font.title, { color: colors.text }, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}

export function Heading({ children, style, numberOfLines }: TextProps) {
  const { colors } = useTheme()
  return (
    <Text style={[font.heading, { color: colors.text }, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}

export function Body({ children, style, numberOfLines, selectable }: TextProps) {
  const { colors } = useTheme()
  return (
    <Text
      style={[font.body, { color: colors.text, lineHeight: 21 }, style]}
      numberOfLines={numberOfLines}
      selectable={selectable}
    >
      {children}
    </Text>
  )
}

export function Muted({ children, style, numberOfLines }: TextProps) {
  const { colors } = useTheme()
  return (
    <Text style={[font.small, { color: colors.muted }, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const { colors } = useTheme()
  return (
    <Row style={{ justifyContent: "space-between", marginTop: spacing.sm }}>
      <Text
        style={[font.small, { color: colors.muted, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6 }]}
      >
        {children}
      </Text>
      {action}
    </Row>
  )
}

// ---------- Buttons ----------

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger"

type ButtonProps = {
  title: string
  onPress?: () => void
  variant?: ButtonVariant
  icon?: IconName
  loading?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  compact?: boolean
}

export function Button({ title, onPress, variant = "primary", icon, loading, disabled, style, compact }: ButtonProps) {
  const { colors } = useTheme()
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary },
    secondary: { bg: "transparent", fg: colors.primary, border: colors.border },
    ghost: { bg: "transparent", fg: colors.primary, border: "transparent" },
    danger: { bg: colors.errorSoft, fg: colors.error, border: "transparent" },
  }
  const p = palette[variant]
  const inactive = disabled || loading
  return (
    <Pressable
      onPress={() => {
        if (inactive) return
        tap()
        onPress?.()
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      android_ripple={{ color: withAlpha(variant === "primary" ? "#ffffff" : "#008236", 0.18) }}
      style={({ pressed }) => [
        styles.button,
        compact && { minHeight: 38, paddingHorizontal: spacing.md },
        {
          backgroundColor: p.bg,
          borderColor: p.border,
          opacity: inactive ? 0.55 : pressed && Platform.OS === "ios" ? 0.75 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} size="small" />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={p.fg} />
      ) : null}
      <Text style={[font.body, styles.buttonText, { color: p.fg }]} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  )
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
  size = 22,
  badge,
}: {
  icon: IconName
  onPress: () => void
  label: string
  color?: string
  size?: number
  badge?: boolean
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={() => {
        tap()
        onPress()
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: colors.primarySoft }]}
    >
      <Ionicons name={icon} size={size} color={color ?? colors.text} />
      {badge ? <View style={[styles.dotBadge, { backgroundColor: colors.error }]} /> : null}
    </Pressable>
  )
}

/** Text action of the native header ("Cancelar"). Symmetric padding keeps the label centred in the iOS 26 capsule. */
export function HeaderTextButton({ title, onPress }: { title: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" style={styles.headerButton}>
      <Text style={[font.body, { color: colors.primary }]}>{title}</Text>
    </Pressable>
  )
}

export function Fab({ icon = "add", label, onPress }: { icon?: IconName; label: string; onPress: () => void }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Pressable
      onPress={() => {
        tap()
        onPress()
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      android_ripple={{ color: "rgba(255,255,255,0.25)", borderless: false }}
      style={({ pressed }) => [
        styles.fab,
        {
          backgroundColor: colors.primary,
          bottom: spacing.lg + Math.max(insets.bottom - 20, 0),
          opacity: pressed && Platform.OS === "ios" ? 0.85 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={22} color={colors.onPrimary} />
      <Text style={[font.body, { color: colors.onPrimary, fontWeight: "600" }]}>{label}</Text>
    </Pressable>
  )
}

// ---------- Inputs ----------

type FieldProps = TextInputProps & {
  label?: string
  error?: string
  hint?: string
  icon?: IconName
  secureToggle?: boolean
  required?: boolean
}

export const TextField = forwardRef<TextInputInstance, FieldProps>(function TextField(
  {
    label,
    error,
    hint,
    icon,
    secureToggle,
    required,
    style,
    multiline,
    secureTextEntry,
    editable = true,
    onFocus,
    onBlur,
    ...props
  },
  ref
) {
  const { colors } = useTheme()
  const [focused, setFocused] = useState(false)
  const [hidden, setHidden] = useState(true)
  const borderColor = error ? colors.error : focused ? colors.primary : colors.border
  return (
    <View style={{ gap: 6 }}>
      {label ? <FieldLabel label={label} required={required} /> : null}
      <View
        style={[
          styles.input,
          {
            borderColor,
            backgroundColor: colors.input,
            borderWidth: focused || error ? 1.5 : 1,
            opacity: editable ? 1 : 0.6,
          },
          multiline && { alignItems: "flex-start", paddingVertical: spacing.sm },
        ]}
      >
        {icon ? (
          <Ionicons name={icon} size={18} color={colors.muted} style={multiline ? { marginTop: 4 } : undefined} />
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.subtle}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          editable={editable}
          multiline={multiline}
          secureTextEntry={secureToggle ? hidden : secureTextEntry}
          accessibilityLabel={label}
          onFocus={(e) => {
            setFocused(true)
            onFocus?.(e)
          }}
          onBlur={(e) => {
            setFocused(false)
            onBlur?.(e)
          }}
          style={[
            font.body,
            { flex: 1, color: colors.text, paddingVertical: Platform.OS === "ios" ? 12 : 8 },
            multiline && { minHeight: 96, textAlignVertical: "top" },
            style,
          ]}
          {...props}
        />
        {secureToggle ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={10}
            accessibilityLabel={hidden ? "Mostrar senha" : "Ocultar senha"}
          >
            <Ionicons name={hidden ? "eye-outline" : "eye-off-outline"} size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <FieldMessage text={error} error /> : hint ? <FieldMessage text={hint} /> : null}
    </View>
  )
})

export function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  const { colors } = useTheme()
  return (
    <Text style={[font.small, { color: colors.muted, fontWeight: "600" }]}>
      {label}
      {required ? <Text style={{ color: colors.error }}> *</Text> : null}
    </Text>
  )
}

export function FieldMessage({ text, error }: { text: string; error?: boolean }) {
  const { colors } = useTheme()
  return (
    <Row gap={4} style={{ alignItems: "flex-start" }}>
      {error ? <Ionicons name="alert-circle" size={14} color={colors.error} style={{ marginTop: 1 }} /> : null}
      <Text style={[font.small, { color: error ? colors.error : colors.muted, flex: 1 }]}>{text}</Text>
    </Row>
  )
}

/** A field that opens something (picker, date) instead of the keyboard. */
export function SelectField({
  label,
  value,
  placeholder,
  onPress,
  error,
  icon,
  required,
  disabled,
  hint,
  onClear,
}: {
  label?: string
  value?: ReactNode
  placeholder?: string
  onPress: () => void
  error?: string
  icon?: IconName
  required?: boolean
  disabled?: boolean
  hint?: string
  onClear?: () => void
}) {
  const { colors } = useTheme()
  const empty = value === undefined || value === null || value === ""
  return (
    <View style={{ gap: 6 }}>
      {label ? <FieldLabel label={label} required={required} /> : null}
      <Pressable
        onPress={() => {
          if (disabled) return
          tap()
          onPress()
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.input,
          {
            borderColor: error ? colors.error : colors.border,
            backgroundColor: pressed ? colors.primarySoft : colors.input,
            borderWidth: error ? 1.5 : 1,
            opacity: disabled ? 0.55 : 1,
            minHeight: 48,
          },
        ]}
      >
        {icon ? <Ionicons name={icon} size={18} color={colors.muted} /> : null}
        <View style={{ flex: 1, paddingVertical: 8 }}>
          {empty ? (
            <Text style={[font.body, { color: colors.subtle }]} numberOfLines={1}>
              {placeholder ?? "Selecionar"}
            </Text>
          ) : typeof value === "string" ? (
            <Text style={[font.body, { color: colors.text }]} numberOfLines={2}>
              {value}
            </Text>
          ) : (
            value
          )}
        </View>
        {!empty && onClear && !disabled ? (
          <Pressable onPress={onClear} hitSlop={10} accessibilityLabel={`Limpar ${label ?? ""}`}>
            <Ionicons name="close-circle" size={18} color={colors.subtle} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-down" size={18} color={colors.muted} />
        )}
      </Pressable>
      {error ? <FieldMessage text={error} error /> : hint ? <FieldMessage text={hint} /> : null}
    </View>
  )
}

export function SwitchRow({
  label,
  description,
  value,
  onChange,
}: {
  label: string
  description?: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={() => {
        tap()
        onChange(!value)
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 44 }}
    >
      <View style={{ flex: 1 }}>
        <Body>{label}</Body>
        {description ? <Muted>{description}</Muted> : null}
      </View>
      <View style={[styles.switchTrack, { backgroundColor: value ? colors.primary : colors.border }]}>
        <View style={[styles.switchThumb, { transform: [{ translateX: value ? 20 : 0 }] }]} />
      </View>
    </Pressable>
  )
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  const { colors } = useTheme()
  return (
    <View style={[styles.segmented, { backgroundColor: colors.skeleton }]} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.value === value
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (active) return
              tap()
              onChange(option.value)
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segment, active && { backgroundColor: colors.card, ...styles.shadow }]}
          >
            <Text
              style={[font.small, { color: active ? colors.text : colors.muted, fontWeight: active ? "600" : "400" }]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

// ---------- Data display ----------

export function Badge({ label, color, icon }: { label: string; color: string; icon?: IconName }) {
  return (
    <View style={[styles.badge, { backgroundColor: withAlpha(color, 0.14) }]}>
      {icon ? (
        <Ionicons name={icon} size={12} color={color} />
      ) : (
        <View style={[styles.dot, { backgroundColor: color }]} />
      )}
      <Text style={[font.tiny, { color, fontWeight: "700" }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

export function Chip({
  label,
  color,
  selected,
  onPress,
  icon,
  onRemove,
}: {
  label: string
  color?: string
  selected?: boolean
  onPress?: () => void
  icon?: IconName
  onRemove?: () => void
}) {
  const { colors } = useTheme()
  const tint = color ?? colors.primary
  const content = (
    <>
      {icon ? (
        <Ionicons name={icon} size={14} color={selected ? colors.primary : colors.muted} />
      ) : color ? (
        <View style={[styles.dot, { backgroundColor: tint }]} />
      ) : null}
      <Text
        style={[
          font.small,
          { color: selected ? colors.primary : colors.text, fontWeight: selected ? "600" : "400", flexShrink: 1 },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} accessibilityLabel={`Remover ${label}`}>
          <Ionicons name="close" size={14} color={colors.muted} />
        </Pressable>
      ) : null}
    </>
  )
  const style = [
    styles.chip,
    {
      borderColor: selected ? colors.primary : colors.border,
      backgroundColor: selected ? colors.primarySoft : colors.card,
    },
  ]
  if (!onPress) return <View style={style}>{content}</View>
  return (
    <Pressable
      onPress={() => {
        tap()
        onPress()
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}
    >
      {content}
    </Pressable>
  )
}

export function ColorDot({ color, size = 10 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
}

export function Avatar({ name, color, size = 40 }: { name: string; color?: string; size?: number }) {
  const { colors } = useTheme()
  const tint = color ?? colors.primary
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: withAlpha(tint, 0.18),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: tint, fontWeight: "700", fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  )
}

export function ProgressBar({ value, color, height = 8 }: { value: number; color?: string; height?: number }) {
  const { colors } = useTheme()
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  return (
    <View
      style={{ height, borderRadius: height / 2, backgroundColor: colors.skeleton, overflow: "hidden" }}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    >
      <View
        style={{ width: `${pct}%`, height: "100%", borderRadius: height / 2, backgroundColor: color ?? colors.primary }}
      />
    </View>
  )
}

export function InfoRow({ icon, label, children }: { icon?: IconName; label: string; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <Row gap={spacing.md} style={{ alignItems: "flex-start", paddingVertical: 6 }}>
      {icon ? <Ionicons name={icon} size={18} color={colors.muted} style={{ marginTop: 2 }} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Muted>{label}</Muted>
        {typeof children === "string" ? <Body selectable>{children}</Body> : children}
      </View>
    </Row>
  )
}

export function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: IconName
  label: string
  value: string
  color?: string
}) {
  const { colors } = useTheme()
  const tint = color ?? colors.primary
  return (
    <View style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[styles.statIcon, { backgroundColor: withAlpha(tint, 0.14) }]}>
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <Text style={[font.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Muted numberOfLines={1}>{label}</Muted>
    </View>
  )
}

/** Horizontal bars (dashboard): label, value and a proportional bar. */
export function BarList({
  items,
  format,
}: {
  items: { name: string; value: number; color?: string }[]
  format?: (n: number) => string
}) {
  const { colors } = useTheme()
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <View style={{ gap: spacing.md }}>
      {items.map((item, index) => (
        <View key={`${item.name}-${index}`} style={{ gap: 6 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Row gap={6} style={{ flex: 1 }}>
              <ColorDot color={item.color ?? colors.primary} />
              <Body numberOfLines={1} style={{ flex: 1 }}>
                {item.name}
              </Body>
            </Row>
            <Text style={[font.small, { color: colors.text, fontWeight: "600" }]}>
              {format ? format(item.value) : item.value}
            </Text>
          </Row>
          <ProgressBar value={(item.value / max) * 100} color={item.color} height={6} />
        </View>
      ))}
    </View>
  )
}

// ---------- States ----------

export function Skeleton({
  height = 16,
  width = "100%",
  style,
}: {
  height?: number
  width?: number | `${number}%`
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const [opacity] = useState(() => new Animated.Value(0.5))
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [opacity])
  return (
    <Animated.View
      style={[{ height, width, borderRadius: radius.sm, backgroundColor: colors.skeleton, opacity }, style]}
    />
  )
}

export function SkeletonList({ count = 5, height = 88 }: { count?: number; height?: number }) {
  return (
    <View style={{ gap: spacing.md }} accessibilityLabel="Carregando">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={height} style={{ borderRadius: radius.md }} />
      ))}
    </View>
  )
}

export function EmptyState({
  icon = "file-tray-outline",
  title,
  message,
  action,
}: {
  icon?: IconName
  title: string
  message?: string
  action?: ReactNode
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.state}>
      <View style={[styles.stateIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={30} color={colors.primary} />
      </View>
      <Heading style={{ textAlign: "center" }}>{title}</Heading>
      {message ? <Muted style={{ textAlign: "center", fontSize: 14 }}>{message}</Muted> : null}
      {action}
    </View>
  )
}

export function ErrorState({
  message,
  onRetry,
  retrying,
}: {
  message: string
  onRetry?: () => void
  retrying?: boolean
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.state}>
      <View style={[styles.stateIcon, { backgroundColor: colors.errorSoft }]}>
        <Ionicons name="cloud-offline-outline" size={30} color={colors.error} />
      </View>
      <Heading style={{ textAlign: "center" }}>Não foi possível carregar</Heading>
      <Muted style={{ textAlign: "center", fontSize: 14 }}>{message}</Muted>
      {onRetry ? (
        <Button title="Tentar novamente" icon="refresh" variant="secondary" onPress={onRetry} loading={retrying} />
      ) : null}
    </View>
  )
}

export function Banner({
  tone = "info",
  message,
  icon,
}: {
  tone?: "info" | "warning" | "error" | "success"
  message: string
  icon?: IconName
}) {
  const { colors } = useTheme()
  const map = {
    info: { fg: colors.info, bg: colors.infoSoft, icon: "information-circle" as IconName },
    warning: { fg: colors.warning, bg: colors.warningSoft, icon: "warning" as IconName },
    error: { fg: colors.error, bg: colors.errorSoft, icon: "alert-circle" as IconName },
    success: { fg: colors.success, bg: colors.primarySoft, icon: "checkmark-circle" as IconName },
  }[tone]
  return (
    <View style={[styles.banner, { backgroundColor: map.bg }]} accessibilityRole="alert">
      <Ionicons name={icon ?? map.icon} size={18} color={map.fg} style={{ marginTop: 1 }} />
      <Text style={[font.small, { color: colors.text, flex: 1, lineHeight: 19 }]}>{message}</Text>
    </View>
  )
}

export function LoadingView() {
  const { colors } = useTheme()
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  )
}

const styles = StyleSheet.create({
  accent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    overflow: "hidden",
  },
  buttonText: { fontWeight: "600", textAlign: "center", flexShrink: 1 },
  headerButton: { minWidth: 44, minHeight: 34, paddingHorizontal: spacing.sm, alignItems: "center", justifyContent: "center" },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  dotBadge: { position: "absolute", top: 9, right: 9, width: 9, height: 9, borderRadius: 5 },
  fab: {
    position: "absolute",
    right: spacing.lg,
    height: 54,
    borderRadius: 27,
    paddingHorizontal: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    overflow: "hidden",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  input: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  switchTrack: { width: 48, height: 28, borderRadius: 14, padding: 3, justifyContent: "center" },
  switchThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#ffffff",
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  segmented: { flexDirection: "row", borderRadius: radius.md, padding: 3 },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  shadow: {
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    alignSelf: "flex-start",
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    maxWidth: "100%",
  },
  stat: {
    flex: 1,
    minWidth: 140,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  statIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  state: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingVertical: 48,
    paddingHorizontal: spacing.xl,
  },
  stateIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  banner: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    alignItems: "flex-start",
  },
})
