import { getIntegrationConfig } from "@/lib/integration-config"
import { logApiCall, logAndNotifyFailure, sessionErrorMessage } from "@/lib/ps-docs/api-helpers"
import { createRubeusClient } from "@/lib/ps-docs/server/rubeus-client"
import {
  LOGS_API_ROOT,
  filterLogsByPortals,
  listLogCategories,
  logTargets,
  timeoutMessage,
} from "@/lib/rubeus-logs/server/logs-api"
import { LOG_TYPE_IDS, type RubeusLogCategory, type RubeusLogRow } from "@/lib/rubeus-logs/types"
import { logFilterSchema, type LogFilterInput } from "@/schemas/rubeus-logs.schema"

const failure = (error: unknown) =>
  sessionErrorMessage(error) ?? timeoutMessage(error) ?? (error as Error).message ?? "Falha ao consultar o portal"

export type SearchRubeusLogsResult =
  | { success: true; logs: RubeusLogRow[]; categories: RubeusLogCategory[]; warning?: string }
  | { success: false; error: string }

/** One or more portals, optionally narrowed to some of their selective processes. A portal that
 *  fails becomes a warning; the search only fails when every portal does. */
export async function runLogSearch(
  { organizationId, userId }: { organizationId: string; userId: string },
  input: LogFilterInput,
  /** Aborted when the user cancels: the requests to Rubeus stop and nothing is reported as failure. */
  signal?: AbortSignal
): Promise<SearchRubeusLogsResult> {
  const parsed = logFilterSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos" }
  const { credentials, type, from, to, portalIds, processos, minDurationMs, categoriesIds } = parsed.data
  const targets = logTargets(portalIds, processos)

  const url = `${LOGS_API_ROOT}/log-filter`
  try {
    const { timeoutMs } = await getIntegrationConfig(organizationId, "RUBEUS")
    const client = createRubeusClient(credentials, { timeoutMs, signal })
    // Categories only feed the table's filter — a failure there must not hide the logs.
    const categoriesPromise = listLogCategories(client).catch(() => [] as RubeusLogCategory[])

    const { logs: allLogs, failed } = await filterLogsByPortals(client, targets, {
      typeIds: LOG_TYPE_IDS[type],
      from,
      to,
      minDurationMs,
      timeoutMs,
    })
    signal?.throwIfAborted()
    if (failed.length === targets.length) throw failed[0].error
    // Category is narrowed here: the `log-filter` body field for it isn't confirmed.
    const logs = categoriesIds.length
      ? allLogs.filter((l) => l.categories_id !== null && categoriesIds.includes(l.categories_id))
      : allLogs
    const warning = failed.length
      ? `Sem os logs do(s) portal(is) ${failed.map((f) => f.portalId).join(", ")}: ${failure(failed[0].error)}`
      : undefined
    const categories = await categoriesPromise
    await logApiCall({
      organizationId,
      userId,
      integration: "PS_DOCS",
      url,
      httpMethod: "POST",
      httpStatus: 200,
      requestSummary: { portalIds, processos, type, from, to, minDurationMs, categoriesIds },
      responseSummary: { logs: logs.length, falhas: failed.length },
    })
    return { success: true, logs, categories, warning }
  } catch (error) {
    if (signal?.aborted) return { success: false, error: "Busca cancelada" }
    await logAndNotifyFailure({ organizationId, userId, url, method: "POST", idPs: portalIds.join(","), error })
    return { success: false, error: failure(error) }
  }
}
