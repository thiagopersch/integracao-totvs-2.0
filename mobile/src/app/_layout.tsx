/**
 * Root: providers + navigation. Screens are guarded by the session state — signed out shows only the
 * login, a pending password reset only the reset screen, and the app itself only when signed in.
 */
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query"
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import * as SystemUI from "expo-system-ui"
import { useEffect, useMemo, useState } from "react"
import { AppState, Platform, View } from "react-native"
import { SafeAreaProvider } from "react-native-safe-area-context"

import { ApiError } from "@/api/client"
import { SessionProvider, useSession } from "@/auth/session"
import { ToastProvider } from "@/components/toast"
import { Button, EmptyState, LoadingView } from "@/components/ui"
import { AppThemeProvider, useTheme } from "@/theme/theme"

SplashScreen.preventAutoHideAsync().catch(() => undefined)

// Queries refetch when the app returns to the foreground.
focusManager.setEventListener((handleFocus) => {
  const subscription = AppState.addEventListener("change", (state) => handleFocus(state === "active"))
  return () => subscription.remove()
})

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        // Network hiccups retry twice; 4xx (permission, not found, validation) never.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  })
}

export default function RootLayout() {
  const [queryClient] = useState(makeQueryClient)
  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <ToastProvider>
              <Navigation />
            </ToastProvider>
          </SessionProvider>
        </QueryClientProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
  )
}

function Navigation() {
  const { colors, dark } = useTheme()
  const { status, user } = useSession()

  useEffect(() => {
    if (status !== "booting") SplashScreen.hideAsync().catch(() => undefined)
  }, [status])

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined)
  }, [colors.background])

  const navigationTheme = useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.card,
        text: colors.text,
        border: colors.border,
        notification: colors.error,
      },
    }
  }, [dark, colors])

  if (status === "booting") return <LoadingView />
  if (status === "offline") return <OfflineScreen />

  const signedIn = status === "signedIn" && !!user
  const mustReset = signedIn && !!user?.changePassword

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text, fontWeight: "600" },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.background },
          animation: Platform.OS === "android" ? "slide_from_right" : "default",
        }}
      >
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ headerShown: false, animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={mustReset}>
          <Stack.Screen
            name="reset-password"
            options={{ title: "Definir nova senha", headerBackVisible: false, gestureEnabled: false }}
          />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !mustReset}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: "fade" }} />
          <Stack.Screen name="demand/[id]" options={{ title: "Demanda" }} />
          <Stack.Screen
            name="demand/form"
            options={{ title: "Demanda", presentation: "modal", gestureEnabled: false }}
          />
          <Stack.Screen name="projects/index" options={{ title: "Projetos" }} />
          <Stack.Screen name="projects/[id]" options={{ title: "Projeto" }} />
          <Stack.Screen name="expenses/index" options={{ title: "Despesas" }} />
          <Stack.Screen
            name="expenses/form"
            options={{ title: "Despesa", presentation: "modal", gestureEnabled: false }}
          />
          <Stack.Screen name="profile" options={{ title: "Meu perfil" }} />
          <Stack.Screen name="change-password" options={{ title: "Alterar senha" }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  )
}

function OfflineScreen() {
  const { colors } = useTheme()
  const { retryBoot, signOut } = useSession()
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: colors.background, gap: 12 }}>
      <EmptyState
        icon="cloud-offline-outline"
        title="Sem conexão com o servidor"
        message="Não foi possível validar sua sessão. Verifique a internet e tente novamente."
        action={<Button title="Tentar novamente" icon="refresh" onPress={retryBoot} />}
      />
      <Button title="Sair e entrar com outra conta" variant="ghost" onPress={() => void signOut()} />
    </View>
  )
}
