/** Short confirmation messages ("Demanda salva") at the bottom of the screen, like the web's toasts. */
import { Ionicons } from "@expo/vector-icons"
import * as Haptics from "expo-haptics"
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react"
import { Animated, Platform, Pressable, StyleSheet, Text } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { font, radius, spacing, useTheme } from "@/theme/theme"

type Tone = "success" | "error" | "info"
type ToastState = { id: number; message: string; tone: Tone }

const ToastContext = createContext<((message: string, tone?: Tone) => void) | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const [toast, setToast] = useState<ToastState | null>(null)
  const [anim] = useState(() => new Animated.Value(0))
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const counter = useRef(0)

  const hide = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setToast(null))
  }, [anim])

  const show = useCallback(
    (message: string, tone: Tone = "success") => {
      if (timer.current) clearTimeout(timer.current)
      counter.current += 1
      setToast({ id: counter.current, message, tone })
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(
          tone === "error" ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success
        ).catch(() => undefined)
      }
      anim.setValue(0)
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }).start()
      timer.current = setTimeout(hide, tone === "error" ? 4500 : 2800)
    },
    [anim, hide]
  )

  const value = useMemo(() => show, [show])
  const icon =
    toast?.tone === "error" ? "alert-circle" : toast?.tone === "info" ? "information-circle" : "checkmark-circle"
  const iconColor = toast?.tone === "error" ? colors.error : toast?.tone === "info" ? colors.info : colors.primary

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.wrap,
            {
              bottom: insets.bottom + 72,
              opacity: anim,
              transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
            },
          ]}
        >
          <Pressable
            onPress={hide}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.toast, { backgroundColor: colors.elevated, borderColor: colors.border }]}
          >
            <Ionicons name={icon} size={20} color={iconColor} />
            <Text style={[font.body, { color: colors.text, flex: 1 }]}>{toast.message}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  )
}

export function useToast() {
  const show = useContext(ToastContext)
  if (!show) throw new Error("useToast fora do ToastProvider")
  return show
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.lg, right: spacing.lg, alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 520,
    width: "100%",
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
})
