/**
 * Light/dark palette — the web's MUI theme (theme/index.ts: primary #008236 / #66d18f, same
 * backgrounds). The user picks Sistema/Claro/Escuro in Perfil; the choice is kept on the device.
 */
import * as SecureStore from "expo-secure-store"
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useColorScheme } from "react-native"

import { accentFor } from "./accent"

export type ThemePreference = "system" | "light" | "dark"

const light = {
  primary: "#008236",
  onPrimary: "#ffffff",
  primarySoft: "rgba(0,130,54,0.10)",
  background: "#f6f8f6",
  card: "#ffffff",
  elevated: "#ffffff",
  text: "#1b1f1d",
  muted: "#5f6662",
  subtle: "#8a918d",
  border: "#e1e5e2",
  input: "#ffffff",
  error: "#d32f2f",
  errorSoft: "rgba(211,47,47,0.10)",
  warning: "#ed6c02",
  warningSoft: "rgba(237,108,2,0.12)",
  success: "#2e7d32",
  info: "#0288d1",
  infoSoft: "rgba(2,136,209,0.10)",
  overlay: "rgba(0,0,0,0.45)",
  skeleton: "#e7ebe8",
}

export type Colors = typeof light

const dark: Colors = {
  primary: "#66d18f",
  onPrimary: "#00391a",
  primarySoft: "rgba(102,209,143,0.14)",
  background: "#0a0e0d",
  card: "#0f1513",
  elevated: "#151c19",
  text: "#ecefed",
  muted: "#a6ada9",
  subtle: "#7b827e",
  border: "#232b28",
  input: "#121816",
  error: "#f2726f",
  errorSoft: "rgba(242,114,111,0.14)",
  warning: "#ffa726",
  warningSoft: "rgba(255,167,38,0.14)",
  success: "#66bb6a",
  info: "#4fc3f7",
  infoSoft: "rgba(79,195,247,0.14)",
  overlay: "rgba(0,0,0,0.6)",
  skeleton: "#1a221f",
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 }
export const font = {
  title: { fontSize: 22, fontWeight: "700" as const },
  heading: { fontSize: 17, fontWeight: "600" as const },
  body: { fontSize: 15 },
  small: { fontSize: 13 },
  tiny: { fontSize: 11 },
}

type ThemeContextValue = {
  colors: Colors
  dark: boolean
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
  /** Key of the user's primary color (web themeColor); null = the default green. */
  setAccent: (accent: string | null) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)
const STORAGE_KEY = "app.theme"

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme()
  const [preference, setPreferenceState] = useState<ThemePreference>("system")
  const [accent, setAccent] = useState<string | null>(null)

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((value) => {
        if (value === "light" || value === "dark" || value === "system") setPreferenceState(value)
      })
      .catch(() => undefined)
  }, [])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    SecureStore.setItemAsync(STORAGE_KEY, next).catch(() => undefined)
  }, [])

  const isDark = preference === "system" ? scheme === "dark" : preference === "dark"
  const value = useMemo(() => {
    const base = isDark ? dark : light
    const tint = accentFor(accent, isDark)
    const colors = tint ? { ...base, ...tint, primarySoft: withAlpha(tint.primary, isDark ? 0.14 : 0.1) } : base
    return { colors, dark: isDark, preference, setPreference, setAccent }
  }, [isDark, accent, preference, setPreference])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error("useTheme fora do AppThemeProvider")
  return value
}

/** "#rrggbb" + alpha → "rgba(...)" (chips tinted by the record's own color). */
export function withAlpha(hex: string, alpha: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return `rgba(128,128,128,${alpha})`
  const n = parseInt(match[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}
