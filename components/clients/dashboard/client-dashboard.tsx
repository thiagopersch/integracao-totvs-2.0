"use client"

import { useState, type ComponentType } from "react"
import Link from "next/link"
import Image from "next/image"
import { useSearchParams } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, ScrollableTabsList, TabsTrigger } from "@/components/ui/tabs"
import { Combobox } from "@/components/ui/combobox"
import { PageHeader } from "@/components/shared/page-header"
import { PeriodSelect } from "@/components/shared/period-select"
import {
  ContractsTab,
  DemandsTab,
  FinanceTab,
  IntegrationsTab,
  OverviewTab,
  ProjectsTab,
  type ClientDashboardAccess,
  type TabProps,
} from "@/components/clients/dashboard/tabs"
import { ContactsTab } from "@/components/clients/dashboard/contacts-tab"
import { DocumentsTab } from "@/components/clients/dashboard/documents-tab"
import { ErrorsTab } from "@/components/clients/dashboard/errors-tab"
import { TimelineTab } from "@/components/clients/dashboard/timeline-tab"
import { ReportButton } from "@/components/clients/dashboard/report-dialog"
import { appDayKey } from "@/lib/app-time"
import type { Period } from "@/lib/period"

export type DashboardClient = {
  id: string
  name: string
  image: string | null
  color: string
  status: boolean
  linkCrm: string | null
}

const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)
const YEARS_LISTED = 6

type TabDef = {
  value: string
  label: string
  Content: ComponentType<TabProps>
  visible: (access: ClientDashboardAccess) => boolean
  usesPeriod: boolean
  /** Its demand figures can be narrowed to one filial. */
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
  { value: "contacts", label: "Contatos", Content: ContactsTab, visible: () => true, usesPeriod: false },
  { value: "documents", label: "Documentos", Content: DocumentsTab, visible: () => true, usesPeriod: false },
  { value: "timeline", label: "Linha do tempo", Content: TimelineTab, visible: () => true, usesPeriod: false },
]

export function ClientDashboard({
  client,
  access,
  branches,
}: {
  client: DashboardClient
  access: ClientDashboardAccess
  /** Active filiais of the client. */
  branches: { id: string; name: string }[]
}) {
  const [branchId, setBranchId] = useState("")
  const searchParams = useSearchParams()
  const [period, setPeriod] = useState<Period | null>(null)
  const [currentYear] = useState(() => Number(appDayKey(new Date()).slice(0, 4)))
  const years = Array.from({ length: YEARS_LISTED }, (_, i) => currentYear - i)
  const tabs = TABS.filter((tab) => tab.visible(access))
  const active = tabs.find((tab) => tab.value === searchParams.get("tab")) ?? tabs[0]

  function selectTab(value: string) {
    const params = new URLSearchParams(window.location.search)
    params.set("tab", value)
    // History API: keeps the tab in the URL without a server render.
    window.history.replaceState(null, "", `?${params.toString()}`)
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <Button variant="ghost" size="sm" render={<Link href="/registry/clients" />}>
        <ArrowLeft className="mr-2 h-4 w-4" /> Clientes
      </Button>
      <PageHeader title={client.name} description={client.linkCrm ?? "Sem link de CRM cadastrado"}>
        {client.image && (
          <Image
            src={client.image}
            alt=""
            width={40}
            height={40}
            sizes="40px"
            className="h-10 w-10 rounded-md border border-input object-contain p-1"
          />
        )}
        <span aria-hidden className="h-3 w-3 rounded-full" style={{ backgroundColor: client.color }} />
        <Badge variant={client.status ? "success" : "destructive"}>{client.status ? "Ativo" : "Inativo"}</Badge>
        {active.usesBranch && branches.length > 0 && (
          <Combobox
            items={[{ value: "all", label: "Todas as filiais" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]}
            value={branchId || "all"}
            onValueChange={(v) => setBranchId(v === "all" ? "" : v)}
            placeholder="Todas as filiais"
            aria-label="Filial"
            className="w-56"
          />
        )}
        {active.usesPeriod && (
          <PeriodSelect
            years={years}
            monthsByYear={Object.fromEntries(years.map((y) => [y, ALL_MONTHS]))}
            value={period}
            onChange={setPeriod}
          />
        )}
        <ReportButton clientId={client.id} clientName={client.name} access={access} branches={branches} defaultBranchId={branchId} />
      </PageHeader>

      <Tabs value={active.value} onValueChange={selectTab}>
        <ScrollableTabsList>
          {tabs.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </ScrollableTabsList>
        {/* Only the open tab is mounted, so only it loads data. */}
        <TabsContent value={active.value} className="pt-4">
          <active.Content clientId={client.id} period={period} access={access} branchId={branchId} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
