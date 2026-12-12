/** Início: the web dashboard's demand/hours/contract blocks for the chosen period, plus shortcuts. */
import { Ionicons } from "@expo/vector-icons"
import { router } from "expo-router"
import { useState } from "react"
import { Pressable, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { currentPeriod, useDashboard, type PeriodValue } from "@/api/hooks"
import type { Dashboard } from "@/api/types"
import { useSession } from "@/auth/session"
import { PeriodBar } from "@/components/period"
import {
  BarList,
  Card,
  ColorDot,
  EmptyState,
  ErrorState,
  Muted,
  ProgressBar,
  Row,
  Screen,
  SectionTitle,
  Skeleton,
  StatCard,
  Title,
  tap,
  type IconName,
} from "@/components/ui"
import { formatHours, formatNumber, formatPercent } from "@/lib/format"
import { usageColor } from "@/lib/labels"
import { font, radius, spacing, useTheme, withAlpha } from "@/theme/theme"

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

function DashboardView({ name }: { name: string }) {
  const [period, setPeriod] = useState<PeriodValue>(() => currentPeriod())
  const query = useDashboard(period)
  const [refreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    try {
      await query.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 2 }}>
        <Title>
          {greeting()}, {name}!
        </Title>
        <Muted style={{ fontSize: 14 }}>Resumo das demandas e contratos</Muted>
      </View>
      <Shortcuts />
      <PeriodBar value={period} onChange={setPeriod} />
      {query.isPending ? (
        <DashboardSkeleton />
      ) : query.isError && !query.data ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : query.data ? (
        <View style={{ gap: spacing.md, opacity: query.isPlaceholderData ? 0.55 : 1 }}>
          <DashboardContent data={query.data} />
        </View>
      ) : null}
    </Screen>
  )
}

function DashboardSkeleton() {
  return (
    <View style={{ gap: spacing.md }}>
      <Row gap={spacing.md}>
        <Skeleton height={110} width="48%" style={{ borderRadius: radius.md }} />
        <Skeleton height={110} width="48%" style={{ borderRadius: radius.md }} />
      </Row>
      <Skeleton height={200} style={{ borderRadius: radius.md }} />
      <Skeleton height={160} style={{ borderRadius: radius.md }} />
    </View>
  )
}

function DashboardContent({ data }: { data: Dashboard }) {
  const { colors } = useTheme()
  const { summary } = data
  const hasDemands = summary.demandCount > 0
  return (
    <>
      <Row gap={spacing.md} style={{ flexWrap: "wrap" }}>
        <StatCard icon="list" label="Demandas" value={formatNumber(summary.demandCount, 0)} />
        <StatCard icon="time" label="Horas lançadas" value={formatHours(summary.totalHours)} color={colors.info} />
      </Row>
      <Row gap={spacing.md} style={{ flexWrap: "wrap" }}>
        <StatCard
          icon="business"
          label="Clientes ativos"
          value={`${summary.totalClients} de ${summary.clientCount}`}
          color={colors.warning}
        />
        <StatCard
          icon="people"
          label="Clientes atendidos"
          value={formatNumber(data.hoursByClient.length, 0)}
          color="#8b5cf6"
        />
      </Row>

      {data.contractsUsage.length > 0 ? (
        <>
          <SectionTitle>Consumo dos contratos · {data.contractsUsageMonthLabel}</SectionTitle>
          <Card>
            {data.contractsUsage.map((c, index) => (
              <View
                key={c.clientId}
                style={{
                  gap: 6,
                  paddingTop: index ? spacing.md : 0,
                  borderTopWidth: index ? 0.5 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <Row style={{ justifyContent: "space-between" }}>
                  <Row gap={6} style={{ flex: 1 }}>
                    <ColorDot color={c.clientColor} />
                    <Text style={[font.body, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                      {c.clientName}
                    </Text>
                  </Row>
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      borderRadius: 999,
                      backgroundColor: withAlpha(usageColor(c.percent), 0.15),
                    }}
                  >
                    <Text style={[font.small, { color: usageColor(c.percent), fontWeight: "700" }]}>
                      {formatPercent(c.percent)}
                    </Text>
                  </View>
                </Row>
                <ProgressBar value={c.percent} color={usageColor(c.percent)} />
                <Muted>
                  {formatHours(c.usedHours)} de {formatHours(c.contractedHours)}
                  {c.extraHours > 0 ? ` · ${formatHours(c.extraHours)} extras` : ""}
                </Muted>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {!hasDemands ? (
        <Card>
          <EmptyState
            icon="calendar-clear-outline"
            title="Nenhuma demanda no período"
            message="Escolha outro período ou registre uma nova demanda."
          />
        </Card>
      ) : (
        <>
          {data.hoursByClient.length > 0 ? (
            <>
              <SectionTitle>Horas por cliente</SectionTitle>
              <Card>
                <BarList
                  items={data.hoursByClient
                    .slice(0, 10)
                    .map((c) => ({ name: c.clientName, value: c.hours, color: c.clientColor }))}
                  format={formatHours}
                />
              </Card>
            </>
          ) : null}

          <SectionTitle>Demandas por status</SectionTitle>
          <Card>
            <BarList items={data.demandsByStatus} />
          </Card>

          <SectionTitle>Demandas por prioridade</SectionTitle>
          <Card>
            <BarList items={data.demandsByPriority} />
          </Card>

          {data.demandsByType.length > 0 ? (
            <>
              <SectionTitle>Demandas por tipo</SectionTitle>
              <Card>
                <BarList items={[...data.demandsByType].sort((a, b) => b.value - a.value).slice(0, 10)} />
              </Card>
            </>
          ) : null}

          {data.analystsUsage.length > 0 ? (
            <>
              <SectionTitle>Horas por analista</SectionTitle>
              <Card>
                {data.analystsUsage.map((a, index) => (
                  <Row
                    key={a.analystId}
                    style={{ justifyContent: "space-between", paddingTop: index ? spacing.sm : 0 }}
                  >
                    <Row gap={6} style={{ flex: 1 }}>
                      <ColorDot color={a.analystColor} />
                      <Text style={[font.body, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                        {a.analystName}
                      </Text>
                    </Row>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>
                        {formatHours(a.hoursNormal + a.hoursExcess)}
                      </Text>
                      {a.hoursExcess > 0 ? (
                        <Muted style={{ color: colors.warning }}>{formatHours(a.hoursExcess)} excedentes</Muted>
                      ) : null}
                    </View>
                  </Row>
                ))}
              </Card>
            </>
          ) : null}

          {data.demandsByAnalyst.length > 0 ? (
            <>
              <SectionTitle>Demandas por analista</SectionTitle>
              <Card>
                <BarList items={[...data.demandsByAnalyst].sort((a, b) => b.value - a.value).slice(0, 10)} />
              </Card>
            </>
          ) : null}
        </>
      )}
    </>
  )
}
