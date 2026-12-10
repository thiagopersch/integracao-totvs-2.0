import { Suspense } from "react"
import { getIntegrationSettings } from "@/actions/integrations/integration-settings"
import { AiInstructionTable } from "@/components/shared/ai-instruction-table"
import { LegalDocumentTable } from "@/components/shared/legal-document-table"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"
import { requirePermission } from "@/lib/rbac"
import { countAiInstructionsByUsage, listAiInstructions } from "@/queries/ai-instructions"
import { listLegalDocuments } from "@/queries/legal-documents"
import { aiInstructionService } from "@/services/ai-instruction.service"
import { legalDocumentService } from "@/services/legal-document.service"
import { IntegrationSettingsClient } from "./integration-settings-client"
import { SettingsTabs } from "./settings-tabs"

type Params = Record<string, string>

export default function SettingsPage({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Configurações" description="Integrações, textos públicos e instruções da IA" />
      <Suspense fallback={<TableSkeleton />}>
        <SettingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function SettingsContent({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const tab = params.tab === "legal" || params.tab === "ia" ? params.tab : "integrations"
  return (
    <SettingsTabs active={tab}>
      {tab === "legal" ? <LegalTexts params={params} /> : tab === "ia" ? <AiInstructions params={params} /> : <Integrations />}
    </SettingsTabs>
  )
}

async function Integrations() {
  let rows: Awaited<ReturnType<typeof getIntegrationSettings>>
  try {
    rows = await getIntegrationSettings()
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Configurações de integrações", error)
    return <MigrationPendingNotice feature="As configurações de integrações" />
  }
  return <IntegrationSettingsClient rows={rows} />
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
  const { organizationId } = await requirePermission("settings", "manage")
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
        Treine o assistente: as instruções ativas entram no prompt do recurso indicado nos cartões abaixo. As do
        sistema trazem o texto padrão e podem ser editadas ou restauradas; use &quot;Nova instrução&quot; para acrescentar regras da sua
        organização (por exemplo, valores padrão ou o estilo da documentação).
      </p>
      <AiInstructionTable data={result.data} meta={result.meta} counts={counts} />
    </>
  )
}
