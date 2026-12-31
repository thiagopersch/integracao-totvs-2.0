"use server"

import { logger } from "@/lib/logger";
import { z } from "zod"
import { after } from "next/server"
import { requirePermission } from "@/lib/rbac"
import type { StoredLog, StoredLogFilter, StoredLogStatus } from "@/lib/rubeus-logs/stored"
import type { RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"
import { logCrmKey } from "@/lib/rubeus-crm/server/client-links"
import { rubeusLogStoreService } from "@/services/rubeus-log-store.service"

/**
 * Rubeus logs stored per client ("Análise de logs" and Clientes › Logs do Inscrições e matrículas).
 * Every action checks the log-analysis grant and that the client is in the caller's scope.
 */
const RESOURCE = "ps_log_analysis"

type Fail = { success: false; error: string }

async function guard(clientId: string, action: "execute" | "delete" = "execute") {
  // Deleting stored logs is a cleanup of the client's data: it needs the log tool AND client update.
  const ctx = await requirePermission(RESOURCE, "execute")
  if (action === "delete") await requirePermission("clients", "update")
  if (!ctx.allowedClientIds.includes(clientId)) throw new Error("Cliente não permitido")
  return ctx
}

const fail = (error: unknown): Fail => ({ success: false, error: (error as Error).message || "Falha ao acessar os logs salvos" })

const rowSchema = z.object({ id: z.number().int() }).passthrough()
const rowsSchema = z.array(rowSchema).max(20_000)

const filterSchema = z
  .object({
    categoriesIds: z.array(z.string()).optional(),
    type: z.enum(["error", "info"]).optional(),
    text: z.string().max(200).optional(),
    minDurationMs: z.number().min(0).optional(),
    maxDurationMs: z.number().min(0).optional(),
    portalIds: z.array(z.number().int()).max(500).optional(),
    selectiveProcessIds: z.array(z.number().int()).max(2000).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .default({})

/** Saves the logs of a search that the client doesn't have yet; returns each log's status. */
export async function storeSearchedLogs(input: { clientId: string; crmId?: string; logs: RubeusLogRow[] }): Promise<{ success: true; status: Record<number, StoredLogStatus> } | Fail> {
  try {
    const ctx = await guard(input.clientId)
    const logs = rowsSchema.parse(input.logs) as unknown as RubeusLogRow[]
    const crmKey = await logCrmKey(input.clientId, input.crmId, ctx)
    return { success: true, status: await rubeusLogStoreService.storeNew(ctx.organizationId, input.clientId, logs, crmKey) }
  } catch (error) {
    return fail(error)
  }
}

/** Overwrites the stored copies with the given (freshly searched) logs. */
export async function syncStoredLogs(input: { clientId: string; crmId?: string; logs: RubeusLogRow[] }): Promise<{ success: true; count: number } | Fail> {
  try {
    const ctx = await guard(input.clientId)
    const logs = rowsSchema.parse(input.logs) as unknown as RubeusLogRow[]
    const crmKey = await logCrmKey(input.clientId, input.crmId, ctx)
    return { success: true, count: await rubeusLogStoreService.sync(ctx.organizationId, input.clientId, logs, crmKey) }
  } catch (error) {
    return fail(error)
  }
}

export async function saveStoredLogDetail(input: { clientId: string; crmId?: string; detail: RubeusLogDetail }): Promise<{ success: boolean }> {
  try {
    const ctx = await guard(input.clientId)
    const { organizationId } = ctx
    if (!Number.isInteger(input.detail?.id)) return { success: false }
    const crmKey = await logCrmKey(input.clientId, input.crmId, ctx)
    // After the response: a file payload is downloaded here, and actions are serialized on the client.
    after(() => rubeusLogStoreService.saveDetail(organizationId, input.clientId, input.detail, { crmKey }).catch((error) => logger.warn("Detalhe de log Rubeus não armazenado", { error: (error as Error).message })))
    return { success: true }
  } catch {
    return { success: false }
  }
}

/** Saved details (decrypted) of up to 200 logs: the dialog asks for one, the export in batches. */
export async function getStoredLogDetails(input: { clientId: string; crmId?: string; crmKey?: string; ids: number[] }): Promise<{ success: true; details: RubeusLogDetail[] } | Fail> {
  try {
    const ctx = await guard(input.clientId)
    const ids = z.array(z.number().int()).max(200).parse(input.ids)
    // The analysis screen names the CRM; saved-log screens pass the key each row carries.
    const crmKey = input.crmId !== undefined ? await logCrmKey(input.clientId, input.crmId, ctx) : z.string().max(255).optional().parse(input.crmKey)
    return { success: true, details: await rubeusLogStoreService.getDetails(ctx.organizationId, input.clientId, ids, { crmKey }) }
  } catch (error) {
    return fail(error)
  }
}

export async function listStoredLogs(input: { clientId: string; crmId?: string; filter?: StoredLogFilter }): Promise<{ success: true; logs: StoredLog[]; categories: { id: string; title: string; count: number }[] } | Fail> {
  try {
    const ctx = await guard(input.clientId)
    const { organizationId } = ctx
    const crmKey = input.crmId === undefined ? undefined : await logCrmKey(input.clientId, input.crmId, ctx)
    const filter = { ...filterSchema.parse(input.filter), crmKey }
    const [logs, categories] = await Promise.all([
      rubeusLogStoreService.list(organizationId, input.clientId, filter),
      rubeusLogStoreService.categories(organizationId, input.clientId),
    ])
    return { success: true, logs, categories }
  } catch (error) {
    return fail(error)
  }
}

export async function countStoredLogs(input: { clientId: string; filter?: StoredLogFilter }): Promise<{ success: true; count: number } | Fail> {
  try {
    const { organizationId } = await guard(input.clientId)
    return { success: true, count: await rubeusLogStoreService.count(organizationId, input.clientId, filterSchema.parse(input.filter)) }
  } catch (error) {
    return fail(error)
  }
}

/** Permanently deletes the client's stored logs matching the filter (none = all of them). */
export async function deleteStoredLogs(input: { clientId: string; filter?: StoredLogFilter }): Promise<{ success: true; count: number } | Fail> {
  try {
    const { organizationId } = await guard(input.clientId, "delete")
    return { success: true, count: await rubeusLogStoreService.deleteMatching(organizationId, input.clientId, filterSchema.parse(input.filter)) }
  } catch (error) {
    return fail(error)
  }
}
