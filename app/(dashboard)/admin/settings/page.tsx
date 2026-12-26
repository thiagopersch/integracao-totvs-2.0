import { Suspense } from "react"
import { redirect } from "next/navigation"
import { getEmailSettings } from "@/actions/integrations/email-settings"
import { getWhatsAppSettings } from "@/actions/integrations/whatsapp-settings"
import { WhatsAppSettingsClient } from "@/components/settings/whatsapp-settings-client"
import { getSecuritySettings } from "@/actions/admin/security-settings"
import { SecuritySettingsClient } from "@/components/settings/security-settings-client"
import { getGoogleAgendaSettings } from "@/actions/integrations/google-agenda"
import { getIntegrationSetting } from "@/actions/integrations/integration-settings"
import { GoogleAgendaSettingsForm } from "@/components/agenda/google-agenda-settings-form"
import { BrandingCard } from "@/components/settings/branding-card"
import { JobsPanel, ServicesPanel } from "@/components/settings/health-panel"
import { ActivityTab } from "@/components/settings/activity-tab"
import { AiTabs } from "@/components/settings/ai-tabs"
import { AiAssistantsSection } from "@/components/ai-assistants/ai-assistants-section"
import { EmailSettingsClient } from "@/components/settings/email-settings-client"
import { IntegrationCard } from "@/components/settings/integration-card"
import { AiInstructionTable } from "@/components/shared/ai-instruction-table"
import { LegalDocumentTable } from "@/components/shared/legal-document-table"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { SectionTabs } from "@/components/shared/section-tabs"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getFirstAllowedRoute } from "@/lib/nav-items"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"
import { requirePermission } from "@/lib/rbac"
import { AI_SECTIONS, RUBEUS_SECTIONS, SETTINGS_TABS, visibleSettingsTabs, type SettingsTab } from "@/lib/settings-tabs"
import { getRequestContext } from "@/lib/tenant"
import { countAiInstructionsByUsage, listAiInstructions } from "@/queries/ai-instructions"
import { organizationIdentity } from "@/queries/organization-identity"
import { listLegalDocuments } from "@/queries/legal-documents"
import { aiInstructionService } from "@/services/ai-instruction.service"
import { legalDocumentService } from "@/services/legal-document.service"
import type { IntegrationKind } from "@/generated/prisma/client"
import { SettingsTabs } from "./settings-tabs"
import { RubeusSectionTabs, type RubeusSectionKey } from "@/components/settings/rubeus-section-tabs"
import { RubeusAccountsSection } from "@/components/rubeus-accounts/rubeus-accounts-section"
import { RubeusRoutineSection } from "@/components/rubeus-routine/rubeus-routine-section"
import { hasPermission } from "@/lib/permissions"

type Params = Record<string, string>

const TAB_HINTS: Partial<Record<SettingsTab, string>> = {
  email: "Conta de onde saem os avisos do sistema por e-mail (e por WhatsApp, se ligado).",
  audit: "Cadastros, chamadas SOAP, e-mails, integrações externas e exclusões bloqueadas, tudo em uma única lista.",
  security:
    "Regras desta organização. Um valor fora do permitido é ajustado ao limite mais próximo ao salvar, e passa a valer em até 30 segundos.",
}

export default function SettingsPage({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Configurações" description="Integrações, assistente de IA, textos legais e auditoria" />
      <Suspense fallback={<TableSkeleton />}>
        <SettingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function SettingsContent({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const { permissions } = await getRequestContext()
  const tabs = visibleSettingsTabs(permissions)
  const tab = tabs.find((t) => t.value === params.tab) ?? tabs[0]
  if (!tab) redirect(getFirstAllowedRoute(permissions))
  return (
    <SettingsTabs
      active={tab.value}
      tabs={tabs.map(({ value, label }) => ({
        value,
        label,
        hint: TAB_HINTS[value],
        content: (
          <Suspense fallback={<TableSkeleton />}>
            <TabBody tab={value} params={params} />
          </Suspense>
        ),
      }))}
    />
  )
}

function TabBody({ tab, params }: { tab: SettingsTab; params: Params }) {
  switch (tab) {
    case "totvs":
      return <IntegrationSection integration="SOAP" />
    case "rubeus":
      return <RubeusTab params={params} />
    case "cielo":
      return <IntegrationSection integration="CIELO" />
    case "tpi":
      return <IntegrationSection integration="TPI" />
    case "sheets":
      return <IntegrationSection integration="GOOGLE_SHEETS" />
    case "storage":
      return <IntegrationSection integration="BLOB" />
    case "email":
      return <Email />
    case "agenda":
      return <GoogleAgenda />
    case "ia":
      return <Ai params={params} />
    case "legal":
      return <LegalTexts params={params} />
    case "audit":
      return <ActivityTab params={params} />
    case "security":
      return <Security />
  }
}

async function Security() {
  const { settings, deliveryProblems, templates } = await getSecuritySettings()
  const { organizationId, allowedClientIds } = await getRequestContext()
  const { branding, isPrimary } = await organizationIdentity(organizationId)
  return (
    <SecuritySettingsClient
      templates={templates}
      initialSettings={settings}
      deliveryProblems={deliveryProblems}
      general={[
        { value: "login", label: "Identidade visual", content: <BrandingCard initial={branding} isPrimary={isPrimary} /> },
        {
          value: "services",
          label: "Serviços",
          content: (
            <Suspense fallback={<TableSkeleton />}>
              <ServicesPanel organizationId={organizationId} allowedClientIds={allowedClientIds} />
            </Suspense>
          ),
        },
        {
          value: "jobs",
          label: "Tarefas periódicas",
          content: (
            <Suspense fallback={<TableSkeleton />}>
              <JobsPanel />
            </Suspense>
          ),
        },
      ]}
    />
  )
}

/** Rubeus: connection, daily error routine and accounts, each shown only with its own permission. */
async function RubeusTab({ params }: { params: Params }) {
  const { permissions } = await getRequestContext()
  const connection = SETTINGS_TABS.find((t) => t.value === "rubeus")!
  const sections: { value: RubeusSectionKey; label: string; content: React.ReactNode }[] = []
  if (hasPermission(permissions, connection.resource, connection.action))
    sections.push({ value: "connection", label: "Conexão", content: <IntegrationSection integration="RUBEUS" /> })
  if (hasPermission(permissions, RUBEUS_SECTIONS.routine.resource, RUBEUS_SECTIONS.routine.action))
    sections.push({
      value: "routine",
      label: "Rotina de erros",
      content: (
        <Suspense fallback={<TableSkeleton />}>
          <RubeusRoutineSection />
        </Suspense>
      ),
    })
  if (hasPermission(permissions, RUBEUS_SECTIONS.accounts.resource, RUBEUS_SECTIONS.accounts.action))
    sections.push({
      value: "accounts",
      label: "Contas Rubeus",
      content: (
        <Suspense fallback={<TableSkeleton />}>
          <RubeusAccountsSection params={params} />
        </Suspense>
      ),
    })
  const active = sections.find((s) => s.value === params.section) ?? sections[0]
  return <RubeusSectionTabs active={active.value} sections={sections} />
}

async function IntegrationSection({ integration }: { integration: IntegrationKind }) {
  let row: Awaited<ReturnType<typeof getIntegrationSetting>>
  try {
    row = await getIntegrationSetting(integration)
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Configurações de integrações", error)
    return <MigrationPendingNotice feature="As configurações de integrações" />
  }
  return <IntegrationCard key={integration} row={row} />
}

async function Email() {
  const settings = await getEmailSettings()
  const whatsapp = await getWhatsAppSettings().catch((error) => {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("WhatsApp", error)
    return undefined
  })
  return (
    <SectionTabs
      sections={[
        { value: "smtp", label: "Servidor de e-mail", content: <EmailSettingsClient initialSettings={settings} /> },
        { value: "limits", label: "Tempo limite", content: <IntegrationSection integration="SMTP" /> },
        {
          value: "whatsapp",
          label: "WhatsApp",
          content: whatsapp === undefined ? <MigrationPendingNotice feature="O envio por WhatsApp" /> : <WhatsAppSettingsClient initialSettings={whatsapp} />,
        },
      ]}
    />
  )
}

async function GoogleAgenda() {
  const data = await getGoogleAgendaSettings().catch((error) => {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Google Agenda", error)
    return null
  })
  if (!data) return <MigrationPendingNotice feature="A integração com o Google Agenda" />
  return <GoogleAgendaSettingsForm initial={data.settings} redirectUri={data.redirectUri} />
}

/** Assistente IA: the assistants table and the instructions, each shown only with its own permission. */
async function Ai({ params }: { params: Params }) {
  const { permissions } = await getRequestContext()
  const canAssistants = hasPermission(permissions, AI_SECTIONS.assistants.resource, AI_SECTIONS.assistants.action)
  const canInstructions = hasPermission(permissions, AI_SECTIONS.instructions.resource, AI_SECTIONS.instructions.action)
  return (
    <AiTabs
      config={
        canAssistants ? (
          <Suspense fallback={<TableSkeleton />}>
            <AiAssistantsSection params={params} />
          </Suspense>
        ) : null
      }
      instructions={
        canInstructions ? (
          <Suspense fallback={<TableSkeleton />}>
            <AiInstructions params={params} />
          </Suspense>
        ) : null
      }
    />
  )
}

async function LegalTexts({ params }: { params: Params }) {
  const { organizationId } = await requirePermission("settings", "manage")
  let result: Awaited<ReturnType<typeof listLegalDocuments>>
  try {
    await legalDocumentService.ensurePinned(organizationId)
    const [field, direction] = (params.sort ?? "").split(":")
    result = await listLegalDocuments(
      {
        page: Number(params.page) || 1,
        pageSize: Number(params.pageSize) || 10,
        search: params.search,
        sort: field
          ? { field, direction: direction === "desc" ? "desc" : "asc" }
          : { field: "title", direction: "asc" },
        filters: params.status ? { status: params.status } : undefined,
      },
      organizationId
    )
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Textos legais", error)
    return <MigrationPendingNotice feature="Os textos legais" />
  }
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        Formatados em Markdown. As páginas públicas mostram os textos da primeira organização cadastrada no sistema.
      </p>
      <LegalDocumentTable data={result.data} meta={result.meta} />
    </>
  )
}

async function AiInstructions({ params }: { params: Params }) {
  const { organizationId } = await requirePermission("ai_settings", "manage")
  let result: Awaited<ReturnType<typeof listAiInstructions>>
  let counts: Awaited<ReturnType<typeof countAiInstructionsByUsage>>
  try {
    await aiInstructionService.ensureDefaults(organizationId)
    const [field, direction] = (params.sort ?? "").split(":")
    const filters: Record<string, string> = {}
    for (const key of ["usage", "origin", "status"]) if (params[key]) filters[key] = params[key]
    result = await listAiInstructions(
      {
        page: Number(params.page) || 1,
        pageSize: Number(params.pageSize) || 10,
        search: params.search,
        sort: field ? { field, direction: direction === "desc" ? "desc" : "asc" } : undefined,
        filters: Object.keys(filters).length ? filters : undefined,
      },
      organizationId
    )
    counts = await countAiInstructionsByUsage(organizationId)
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Instruções da IA", error)
    return <MigrationPendingNotice feature="As instruções da IA" />
  }
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        Treine o assistente: as instruções ativas entram no prompt do recurso indicado nos cartões abaixo. As do sistema
        trazem o texto padrão e podem ser editadas ou restauradas; use &quot;Nova instrução&quot; para acrescentar
        regras da sua organização (por exemplo, valores padrão ou o estilo da documentação).
      </p>
      <AiInstructionTable data={result.data} meta={result.meta} counts={counts} />
    </>
  )
}
