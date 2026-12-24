/** Types of the "dashboard.*" procedures and the small pieces every dashboard tab uses. */
import { keepPreviousData } from "@tanstack/react-query"
import { Text, View } from "react-native"

import type { PeriodValue } from "@/api/hooks"
import { useRpc } from "@/api/rpc"
import type { ChartRow, Series } from "@/components/charts"
import { Muted } from "@/components/ui"
import { periodArg } from "@/modules/clients/tabs"
import { font, spacing, useTheme } from "@/theme/theme"

export type Named = { name: string; value: number; color?: string }

export type UsageLevel = "ok" | "warning" | "critical" | "finished" | "exceeded"
export const USAGE_LEVEL_LABELS: Record<UsageLevel, string> = {
  ok: "Normal",
  warning: "Atenção",
  critical: "Crítico",
  finished: "Finalizado",
  exceeded: "Excedido",
}
export const USAGE_LEVEL_COLORS: Record<UsageLevel, string> = {
  ok: "#22c55e",
  warning: "#eab308",
  critical: "#f97316",
  finished: "#3b82f6",
  exceeded: "#ef4444",
}

export type AnalystValues = {
  hoursNormal: number
  hoursExcess: number
  valueNormal: number
  valueExcess: number
  valueTotal: number
}
export type AnalystUsage = {
  analystId: string
  analystName: string
  analystColor: string
  totals: AnalystValues
  contracts: (AnalystValues & { contractId: string; clientName: string; clientColor: string })[]
}

export type DashboardStats = {
  stats: {
    totalClients: number
    totalTbcs: number
    totalUsers: number
    todaySoapCalls: number
    failedToday: number
    successRate: number
    avgDuration: number
    medianDuration: number
    unidentifiedSoapCalls: number
    clientCount: number
  }
  recentLogs: SoapLog[]
  chartData: ChartRow[]
  clientStatusData: Named[]
  tbcStatusData: Named[]
  filterStatusData: Named[]
  sentencesByCategory: Named[]
  demandsByStatus: Named[]
  demandsByPriority: Named[]
  demandsByType: Named[]
  demandsByTag: Named[]
  demandsByAnalyst: Named[]
  demandsByClient: Named[]
  clientHoursRanking: { name: string; contratadas: number; gastas: number; color: string }[]
  contractsUsage: {
    clientId: string
    clientName: string
    clientColor: string
    usedHours: number
    contractedHours: number
    baseHours: number
    extraHours: number
    percent: number
    level: UsageLevel
  }[]
  contractsUsageMonthLabel: string
  analystsUsage: AnalystUsage[]
  today: string
  access: {
    projects: boolean
    analysts: boolean
    finance: boolean
    soap: boolean
    backups: boolean
    integrationsApi: boolean
  }
}

export type SoapLog = {
  id: string
  dataserver: string | null
  process: string | null
  method: string | null
  status: number | null
  duration: number | null
  error: string | null
  createdAt: string
  user?: { name: string } | null
}

export type TabProps = { period: PeriodValue; data: DashboardStats; pending: boolean }

export const VALUE: Series[] = [{ key: "value", name: "Quantidade" }]

/** One insight section of the current period (kept on screen while another period loads). */
export function useSection<T>(name: string, period?: PeriodValue) {
  return useRpc<T>(name, period === undefined ? [] : [periodArg(period)], {
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
  })
}

export function Heading({ title, hint }: { title: string; hint?: string }) {
  const { colors } = useTheme()
  return (
    <View style={{ gap: 2, marginTop: spacing.sm }}>
      <Text style={[font.heading, { color: colors.text }]}>{title}</Text>
      {hint ? <Muted>{hint}</Muted> : null}
    </View>
  )
}
