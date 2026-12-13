/** Início: shortcuts plus the web dashboard, tab by tab, for the chosen period. */
import { Ionicons } from "@expo/vector-icons"
import { keepPreviousData, useQueryClient } from "@tanstack/react-query"
import { router } from "expo-router"
import { useState, type ComponentType } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { currentPeriod, type PeriodValue } from "@/api/hooks"
import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PeriodBar } from "@/components/period"
import {
  Chip,
  EmptyState,
  ErrorState,
  Fab,
  Muted,
  Row,
  Screen,
  SkeletonList,
  Title,
  tap,
  type IconName,
} from "@/components/ui"
import { periodArg } from "@/modules/clients/tabs"
import { AnalystsTab, FinanceTab } from "@/modules/dashboard/finance"
import { IntegrationsTab } from "@/modules/dashboard/integrations"
import { ClientsTab, DemandsTab, OverviewTab } from "@/modules/dashboard/overview"
import { ProjectsTab } from "@/modules/dashboard/projects"
import type { DashboardStats, TabProps } from "@/modules/dashboard/shared"
import { font, radius, spacing, useTheme } from "@/theme/theme"

function greeting() {
  const hour = new Date().getHours()
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"
}

export default function HomeScreen() {
  const { user, can } = useSession()
  const firstName = (user?.name ?? "").split(" ")[0]
  return can("dashboard", "view") ? <DashboardView name={firstName} /> : <Welcome name={firstName} />
}

function Shortcuts() {
  const { can } = useSession()
  const items: { icon: IconName; label: string; onPress: () => void; show: boolean }[] = [
    {
      icon: "add-circle-outline",
      label: "Nova demanda",
      onPress: () => router.push("/demand/form"),
      show: can("demands", "create"),
    },
    {
      icon: "list-outline",
      label: "Demandas",
      onPress: () => router.navigate("/demands"),
      show: can("demands", "read"),
    },
    {
      icon: "briefcase-outline",
      label: "Projetos",
      onPress: () => router.push("/projects"),
      show: can("projects", "read"),
    },
    {
      icon: "wallet-outline",
      label: "Despesas",
      onPress: () => router.push("/expenses"),
      show: can("expenses", "read"),
    },
  ]
  const visible = items.filter((i) => i.show)
  if (!visible.length) return null
  return (
    <Row gap={spacing.sm} style={{ flexWrap: "wrap" }}>
      {visible.map((item) => (
        <ShortcutButton key={item.label} icon={item.icon} label={item.label} onPress={item.onPress} />
      ))}
    </Row>
  )
}

function ShortcutButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={() => {
        tap()
        onPress()
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: "22%",
        minWidth: 76,
        alignItems: "center",
        gap: 6,
        paddingVertical: spacing.md,
        borderRadius: radius.md,
        backgroundColor: pressed ? colors.primarySoft : colors.card,
        borderWidth: 1,
        borderColor: colors.border,
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: colors.primarySoft,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <Text style={[font.tiny, { color: colors.text, fontWeight: "600", textAlign: "center" }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

function Welcome({ name }: { name: string }) {
  return (
    <Screen>
      <Title>
        {greeting()}, {name}!
      </Title>
      <Muted style={{ fontSize: 14 }}>O que você quer fazer agora?</Muted>
      <Shortcuts />
      <EmptyState
        icon="stats-chart-outline"
        title="Painel indisponível"
        message="Seu perfil não tem acesso ao painel. Use os atalhos acima."
      />
    </Screen>
  )
}

type DashboardTab = {
  value: string
  label: string
  Content: ComponentType<TabProps>
  visible: (access: DashboardStats["access"]) => boolean
}

const TABS: DashboardTab[] = [
  { value: "overview", label: "Visão Geral", Content: OverviewTab, visible: () => true },
  { value: "integrations", label: "Integrações", Content: IntegrationsTab, visible: () => true },
  { value: "clients", label: "Clientes/TBCs/Filtros", Content: ClientsTab, visible: () => true },
  { value: "demands", label: "Demandas", Content: DemandsTab, visible: () => true },
  { value: "projects", label: "Projetos", Content: ProjectsTab, visible: (a) => a.projects },
  { value: "analysts", label: "Analistas", Content: AnalystsTab, visible: (a) => a.analysts },
  { value: "finance", label: "Financeiro", Content: FinanceTab, visible: (a) => a.finance },
]

function DashboardView({ name }: { name: string }) {
  const [period, setPeriod] = useState<PeriodValue>(() => currentPeriod())
  const [active, setActive] = useState("overview")
  const client = useQueryClient()
  const query = useRpc<DashboardStats>("dashboard.stats", [periodArg(period)], {
    placeholderData: keepPreviousData,
  })
  const [refreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    try {
      await client.invalidateQueries({ queryKey: ["rpc", "dashboard"] })
    } finally {
      setRefreshing(false)
    }
  }

  // The web's floating bubble: only for who has the assistant.
  const assistant = useRpc<{ enabled: boolean }>("assistant.enabled", [], { staleTime: 5 * 60_000 })
  const tabs = query.data ? TABS.filter((t) => t.visible(query.data.access)) : []
  const current = tabs.find((t) => t.value === active) ?? tabs[0]

  return (
    <View style={{ flex: 1 }}>
      <Screen refreshing={refreshing} onRefresh={refresh} bottomInset={assistant.data?.enabled ? 72 : 0}>
        <View style={{ gap: 2 }}>
          <Title>
            {greeting()}, {name}!
          </Title>
          <Muted style={{ fontSize: 14 }}>Monitoramento do sistema de integração TOTVS RM</Muted>
        </View>
        <Shortcuts />
        <PeriodBar value={period} onChange={setPeriod} />
        {query.isError && !query.data ? (
          <ErrorState
            message={errorMessage(query.error)}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        ) : !query.data || !current ? (
          <SkeletonList count={4} height={100} />
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {tabs.map((t) => (
                <Chip
                  key={t.value}
                  label={t.label}
                  selected={t.value === current.value}
                  onPress={() => setActive(t.value)}
                />
              ))}
            </ScrollView>
            {/* Only the open tab is mounted, so only it loads data. */}
            <View style={{ gap: spacing.md }}>
              <current.Content period={period} data={query.data} pending={query.isPlaceholderData} />
            </View>
          </>
        )}
      </Screen>
      {assistant.data?.enabled ? (
        <Fab icon="sparkles" label="Assistente IA" onPress={() => router.push("/assistant")} />
      ) : null}
    </View>
  )
}
