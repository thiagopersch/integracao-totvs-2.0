/**
 * Sign-in state. Only the API token (never the password), the server address and the last e-mail
 * are kept, in the device's secure storage (Keychain / Android Keystore). On every start the token
 * is renewed (sliding 30 days) and the profile/permissions reloaded, so a user deactivated or with a
 * changed password on the web loses access here too.
 */
import { useQueryClient } from "@tanstack/react-query"
import Constants from "expo-constants"
import * as SecureStore from "expo-secure-store"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppState } from "react-native"

import { ApiError, api, configureApi } from "@/api/client"
import type { AuthResponse, SessionUser } from "@/api/types"
import { devServerFromHostUri } from "@/lib/server-url"

const KEY_TOKEN = "auth.token"
const KEY_SERVER = "auth.serverUrl"
const KEY_EMAIL = "auth.email"
const REFRESH_EVERY_MS = 6 * 60 * 60 * 1000

export const PRODUCTION_SERVER_URL: string =
  (Constants.expoConfig?.extra as { defaultServerUrl?: string } | undefined)?.defaultServerUrl ??
  "https://perschtech.vercel.app"

/** Running from Expo Go / a dev build: the web system on the Mac that serves the app (port 3000). */
export const DEV_SERVER_URL: string | null = __DEV__ ? devServerFromHostUri(Constants.expoConfig?.hostUri) : null

/** First server shown before any login: the Mac's server in development, production otherwise. */
export const DEFAULT_SERVER_URL: string = DEV_SERVER_URL ?? PRODUCTION_SERVER_URL

export type SessionStatus = "booting" | "offline" | "signedOut" | "signedIn"

type SessionContextValue = {
  status: SessionStatus
  user: SessionUser | null
  serverUrl: string
  lastEmail: string
  /** Message shown on the login screen after an automatic sign-out. */
  notice: string | null
  signIn: (serverUrl: string, email: string, password: string, second?: { code?: string; codeByEmail?: boolean }) => Promise<void>
  signOut: (notice?: string) => Promise<void>
  /** After a password change/reset: the server issued a new token. */
  applyAuth: (auth: AuthResponse) => Promise<void>
  updateUser: (user: SessionUser) => void
  retryBoot: () => void
  can: (resource: string, action?: string) => boolean
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<SessionStatus>("booting")
  const [user, setUser] = useState<SessionUser | null>(null)
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL)
  const [lastEmail, setLastEmail] = useState("")
  const [notice, setNotice] = useState<string | null>(null)
  const lastRefresh = useRef(0)
  const signingOut = useRef(false)

  const clearLocal = useCallback(async () => {
    configureApi({ token: null })
    await SecureStore.deleteItemAsync(KEY_TOKEN).catch(() => undefined)
    queryClient.clear()
    setUser(null)
  }, [queryClient])

  const signOut = useCallback(
    async (message?: string) => {
      if (signingOut.current) return
      signingOut.current = true
      try {
        await clearLocal()
        setNotice(message ?? null)
        setStatus("signedOut")
      } finally {
        signingOut.current = false
      }
    },
    [clearLocal]
  )

  const applyAuth = useCallback(async (auth: AuthResponse) => {
    configureApi({ token: auth.token })
    await SecureStore.setItemAsync(KEY_TOKEN, auth.token)
    lastRefresh.current = Date.now()
    setUser(auth.user)
    setNotice(null)
    setStatus("signedIn")
  }, [])

  const refresh = useCallback(async () => {
    const auth = await api<AuthResponse>("/auth/refresh", { method: "POST" })
    await applyAuth(auth)
  }, [applyAuth])

  const boot = useCallback(async () => {
    const [token, savedServer, savedEmail] = await Promise.all([
      SecureStore.getItemAsync(KEY_TOKEN).catch(() => null),
      SecureStore.getItemAsync(KEY_SERVER).catch(() => null),
      SecureStore.getItemAsync(KEY_EMAIL).catch(() => null),
    ])
    const server = savedServer || DEFAULT_SERVER_URL
    setServerUrl(server)
    setLastEmail(savedEmail ?? "")
    configureApi({ baseUrl: server, token })
    if (!token) {
      setStatus("signedOut")
      return
    }
    try {
      await refresh()
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await signOut(error.status === 401 ? "Sua sessão expirou. Entre novamente." : error.message)
      } else {
        setStatus("offline")
      }
    }
  }, [refresh, signOut])

  useEffect(() => {
    configureApi({
      onUnauthorized: () => void signOut("Sua sessão expirou. Entre novamente."),
      onPasswordChangeRequired: () => setUser((current) => (current ? { ...current, changePassword: true } : current)),
    })
    // boot() sets state only after awaiting SecureStore / the server (syncing with external systems).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void boot()
    // boot only once on mount; retryBoot() re-runs it on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Coming back to the app after a while renews the token and the permissions.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" || status !== "signedIn") return
      if (Date.now() - lastRefresh.current < REFRESH_EVERY_MS) return
      refresh().catch(() => undefined)
    })
    return () => subscription.remove()
  }, [refresh, status])

  const signIn = useCallback(
    async (server: string, email: string, password: string, second?: { code?: string; codeByEmail?: boolean }) => {
      const auth = await api<AuthResponse>("/auth/login", {
        method: "POST",
        body: { email, password, ...second },
        auth: false,
        baseUrl: server,
      })
      queryClient.clear()
      configureApi({ baseUrl: server })
      setServerUrl(server)
      setLastEmail(email)
      await Promise.all([SecureStore.setItemAsync(KEY_SERVER, server), SecureStore.setItemAsync(KEY_EMAIL, email)])
      await applyAuth(auth)
    },
    [applyAuth, queryClient]
  )

  const can = useCallback(
    (resource: string, action = "read") => !!user?.permissions.includes(`${resource}:${action}`),
    [user]
  )

  const value = useMemo<SessionContextValue>(
    () => ({
      status,
      user,
      serverUrl,
      lastEmail,
      notice,
      signIn,
      signOut,
      applyAuth,
      updateUser: setUser,
      retryBoot: () => {
        setStatus("booting")
        void boot()
      },
      can,
    }),
    [status, user, serverUrl, lastEmail, notice, signIn, signOut, applyAuth, boot, can]
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext)
  if (!value) throw new Error("useSession fora do SessionProvider")
  return value
}
