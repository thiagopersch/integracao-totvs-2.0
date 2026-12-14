/**
 * Client dashboard (app/(dashboard)/registry/clients/[id]): header, period for the tabs that use it,
 * the monthly report and the tabs the user may open (same `access` as the web page).
 */
import { Stack, useLocalSearchParams } from "expo-router"
import { useState, type ComponentType } from "react"
import { Image, ScrollView, Text, View } from "react-native"

import { ApiError, getApiBaseUrl } from "@/api/client"
import type { PeriodValue } from "@/api/hooks"
import { useRpc } from "@/api/rpc"
import { PeriodBar } from "@/components/period"
import { PickerField } from "@/components/picker"
import {
  Badge,
  Button,
  Chip,
  ColorDot,
  EmptyState,
  ErrorState,
  Muted,
  Row,
  Screen,
  SkeletonList,
} from "@/components/ui"
import { ErrorsTab } from "@/modules/clients/errors"
import { ReportSheet } from "@/modules/clients/report"
import {
  ContractsTab,
  DemandsTab,
  FinanceTab,
  IntegrationsTab,
  OverviewTab,
  ProjectsTab,
  type ClientAccess,
  type TabProps,
} from "@/modules/clients/tabs"
import { TimelineTab } from "@/modules/clients/timeline"
import { font, radius, spacing, useTheme } from "@/theme/theme"

type ClientDetail = {
  client: {
    id: string
    name: string
    image: string | null
    color: string
    status: boolean
    linkCrm: string | null
    deletedAt: string | null
  }
  access: ClientAccess
  branches: { id: string; name: string; color: string }[]
}

type TabDef = {
  value: string
  label: string
  Content: ComponentType<TabProps>
  visible: (access: ClientAccess) => boolean
  usesPeriod: boolean
  /** Narrowed by the filial picked in the header. */
  usesBranch?: boolean
}

const TABS: TabDef[] = [
  { value: "overview", label: "Visão geral", Content: OverviewTab, visible: () => true, usesPeriod: false, usesBranch: true },
  { value: "errors", label: "Erros", Content: ErrorsTab, visible: (a) => a.logs, usesPeriod: true },
  {
    value: "integrations",
    label: "Integrações",
    Content: IntegrationsTab,
    visible: (a) => a.integrations,
    usesPeriod: true,
  },
  { value: "demands", label: "Demandas", Content: DemandsTab, visible: (a) => a.demands, usesPeriod: true, usesBranch: true },
  { value: "contracts", label: "Contratos", Content: ContractsTab, visible: (a) => a.contracts, usesPeriod: true },
  { value: "projects", label: "Projetos", Content: ProjectsTab, visible: (a) => a.projects, usesPeriod: false },
  { value: "finance", label: "Financeiro", Content: FinanceTab, visible: (a) => a.finance, usesPeriod: true },
  { value: "timeline", label: "Linha do tempo", Content: TimelineTab, visible: () => true, usesPeriod: false },
]

const imageUri = (path: string | null) => {
  if (!path) return null
  if (/^https?:/.test(path)) return path
  const base = getApiBaseUrl()
  return base ? `${base}${path}` : null
}

export default function ClientDashboardScreen() {
  const { colors } = useTheme()
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>()
  const query = useRpc<ClientDetail | null>("clients.get", [id])
  const [period, setPeriod] = useState<PeriodValue>(null)
  const [active, setActive] = useState<string | undefined>(tab)
  const [reportOpen, setReportOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [branchId, setBranchId] = useState("all")

  if (query.isPending) {
    return (
      <Screen>
        <SkeletonList count={4} height={100} />
      </Screen>
    )
  }
  const detail = query.data
  if (query.isError || !detail || detail.client.deletedAt || !detail.access.dashboard) {
    const failed = query.isError && !(query.error instanceof ApiError && query.error.status === 404)
    return (
      <Screen>
        {failed ? (
          <ErrorState message="Não foi possível carregar o cliente." onRetry={() => void query.refetch()} />
        ) : (
          <EmptyState
            icon="search-outline"
            title="Cliente não encontrado"
            message="Ele pode ter sido excluído ou você não tem acesso ao dashboard."
          />
        )}
      </Screen>
    )
  }

  const { client, access, branches } = detail
  const branch = branches.find((b) => b.id === branchId)
  const tabs = TABS.filter((t) => t.visible(access))
  const current = tabs.find((t) => t.value === active) ?? tabs[0]
  const logo = imageUri(client.image)

  return (
    <>
      <Stack.Screen options={{ title: client.name }} />
      <Screen
        refreshing={refreshing}
        onRefresh={async () => {
          setRefreshing(true)
          try {
            await query.refetch()
          } finally {
            setRefreshing(false)
          }
        }}
      >
        <Row gap={spacing.md}>
          {logo ? (
            <Image
              source={{ uri: logo }}
              style={{ width: 44, height: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border }}
              resizeMode="contain"
            />
          ) : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={spacing.sm}>
              <ColorDot color={client.color} size={12} />
              <Text style={[font.heading, { color: colors.text, flex: 1 }]} numberOfLines={2}>
                {client.name}
              </Text>
            </Row>
            <Muted numberOfLines={1}>{client.linkCrm ?? "Sem link de CRM cadastrado"}</Muted>
          </View>
          <Badge label={client.status ? "Ativo" : "Inativo"} color={client.status ? "#16a34a" : "#dc2626"} />
        </Row>
        <Button
          title="Relatório mensal"
          icon="document-text-outline"
          variant="secondary"
          compact
          onPress={() => setReportOpen(true)}
        />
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
        {current.usesBranch && branches.length > 0 ? (
          <PickerField
            label="Filial"
            options={[{ id: "all", name: "Todas as filiais" }, ...branches]}
            value={[branchId]}
            onChange={(v) => setBranchId(v[0] ?? "all")}
          />
        ) : null}
        {current.usesPeriod ? <PeriodBar value={period} onChange={setPeriod} /> : null}
        {/* Only the open tab is mounted, so only it loads data. */}
        <current.Content key={current.value} clientId={client.id} period={period} access={access} branchId={branch?.id} />
      </Screen>
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        clientId={client.id}
        clientName={client.name}
        access={access}
        branches={branches}
        defaultBranchId={branch?.id}
      />
    </>
  )
}
