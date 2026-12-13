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
  const { colors, dark, setAccent } = useTheme()
  const { status, user } = useSession()

  useEffect(() => {
    setAccent(user?.themeColor ?? null)
  }, [user?.themeColor, setAccent])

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
          <Stack.Screen name="demand/import" options={{ title: "Importar demandas", presentation: "modal" }} />
          <Stack.Screen name="agenda/index" options={{ title: "Agenda" }} />
          <Stack.Screen name="agenda/event" options={{ title: "Evento" }} />
          <Stack.Screen name="agenda/form" options={{ title: "Evento", presentation: "modal", gestureEnabled: false }} />
          <Stack.Screen name="projects/index" options={{ title: "Projetos" }} />
          <Stack.Screen name="projects/[id]" options={{ title: "Projeto" }} />
          <Stack.Screen name="projects/form" options={{ title: "Projeto" }} />
          <Stack.Screen name="projects/task" options={{ title: "Tarefa" }} />
          <Stack.Screen name="projects/task-form" options={{ title: "Tarefa" }} />
          <Stack.Screen name="projects/properties" options={{ title: "Propriedades" }} />
          <Stack.Screen name="projects/mapper/index" options={{ title: "Mapeador de Experiências" }} />
          <Stack.Screen name="projects/mapper/[id]" options={{ title: "Mapeamento" }} />
          <Stack.Screen name="expenses/index" options={{ title: "Despesas" }} />
          <Stack.Screen
            name="expenses/form"
            options={{ title: "Despesa", presentation: "modal", gestureEnabled: false }}
          />
          <Stack.Screen name="profile" options={{ title: "Meu perfil" }} />
          <Stack.Screen name="assistant" options={{ title: "Assistente IA" }} />
          <Stack.Screen name="change-password" options={{ title: "Alterar senha" }} />
          <Stack.Screen name="totvs/tbcs/[id]/checklist" options={{ title: "Checklist" }} />
          <Stack.Screen name="totvs/tbcs/[id]/permissions" options={{ title: "Permissões" }} />
          <Stack.Screen name="totvs/backups/[filterId]" options={{ title: "Backups" }} />
          <Stack.Screen name="totvs/reports" options={{ title: "Relatórios" }} />
          <Stack.Screen name="integrations/report-schedules" options={{ title: "Envio de relatórios" }} />
          <Stack.Screen name="integrations/sheet-syncs" options={{ title: "Planilhas Google" }} />
          <Stack.Screen name="integrations/share-links" options={{ title: "Links compartilhados" }} />
          <Stack.Screen name="integrations/message-templates/index" options={{ title: "Templates de mensagem" }} />
          <Stack.Screen name="integrations/message-templates/editor" options={{ title: "Template" }} />
          <Stack.Screen name="integrations/cielo" options={{ title: "Cielo" }} />
          <Stack.Screen name="admin/users" options={{ title: "Usuários" }} />
          <Stack.Screen name="admin/roles/index" options={{ title: "Papéis e permissões" }} />
          <Stack.Screen name="admin/roles/editor" options={{ title: "Papel" }} />
          <Stack.Screen name="admin/settings" options={{ title: "Configurações" }} />
          <Stack.Screen name="integrations/tpi" options={{ title: "TPI TOTVS" }} />
          <Stack.Screen name="integrations/tpc" options={{ title: "TPC TOTVS" }} />
          <Stack.Screen name="totvs/soap/builder" options={{ title: "SOAP" }} />
          <Stack.Screen name="totvs/soap/favorites" options={{ title: "Favoritos SOAP" }} />
          <Stack.Screen name="totvs/soap/templates" options={{ title: "Templates SOAP" }} />
          <Stack.Screen name="rubeus/docs" options={{ title: "Gerar documentação" }} />
          <Stack.Screen name="rubeus/sql-docs" options={{ title: "Documentar consultas" }} />
          <Stack.Screen name="rubeus/logic-docs" options={{ title: "Trilhas de lógica" }} />
          <Stack.Screen name="rubeus/compare" options={{ title: "Comparar processos" }} />
          <Stack.Screen name="rubeus/field-search" options={{ title: "Buscar elementos" }} />
          <Stack.Screen name="rubeus/log-analysis" options={{ title: "Análise de logs" }} />
          <Stack.Screen name="rubeus/routine" options={{ title: "Rotina de erros" }} />
          <Stack.Screen name="rubeus/form-tests" options={{ title: "Testes automatizados" }} />
          <Stack.Screen name="rubeus/generation" options={{ title: "Geração salva" }} />
          <Stack.Screen name="totvs/rm-files" options={{ title: "Arquivos" }} />
          <Stack.Screen name="totvs/import-sentences" options={{ title: "Importar sentenças" }} />
          <Stack.Screen name="crud/[entity]/index" options={{ title: "" }} />
          <Stack.Screen name="clients/[id]/index" options={{ title: "Cliente" }} />
          <Stack.Screen name="clients/[id]/history" options={{ title: "Histórico de gerações" }} />
          <Stack.Screen name="clients/[id]/meetings" options={{ title: "Reuniões" }} />
          <Stack.Screen name="clients/[id]/logs" options={{ title: "Logs" }} />
          <Stack.Screen name="contracts/extra-hours" options={{ title: "Horas extras", presentation: "modal" }} />
          <Stack.Screen
            name="crud/[entity]/form"
            options={{ title: "", presentation: "modal", gestureEnabled: false }}
          />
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
