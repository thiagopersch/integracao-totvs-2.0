import { getAiAssistants } from "@/actions/integrations/ai-assistants"
import { AiAssistantTable } from "@/components/ai-assistants/ai-assistant-table"
import type { AiAssistantRow } from "@/components/ai-assistants/shared"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

const FILTER_KEYS = ["status", "provider"] as const

/** Assistentes IA, shown as the first section of Administração › Gerais › Assistente IA. */
export async function AiAssistantsSection({ params }: { params: Record<string, string> }) {
  const filters = Object.fromEntries(FILTER_KEYS.filter((key) => params[key]).map((key) => [key, params[key]]))
  let result: Awaited<ReturnType<typeof getAiAssistants>>
  try {
    result = await getAiAssistants({
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 10,
      search: params.search,
      sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      filters,
    })
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Assistentes IA", error)
    return <MigrationPendingNotice feature="Os assistentes de IA" />
  }

  const rows: AiAssistantRow[] = result.data.map((assistant) => ({
    ...assistant,
    lastCheckedAt: assistant.lastCheckedAt?.toISOString() ?? null,
    createdAt: assistant.createdAt.toISOString(),
  }))
  return <AiAssistantTable data={rows} meta={result.meta} activeCount={result.activeCount} providersWithKey={result.providersWithKey} />
}
