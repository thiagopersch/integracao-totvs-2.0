"use server"

import type { ClientCrmLinks } from "@/lib/rubeus-crm/link"
import { withCrmBranches } from "@/lib/rubeus-crm/server/client-links"
import { updateTag } from "@/lib/cache-invalidate"
import { z } from "zod"
import type { Prisma } from "@/generated/prisma/client"
import { listScopedClients } from "@/queries/registries"
import { hasPermission } from "@/lib/permissions"
import { requirePermission } from "@/lib/rbac"
import { RUBEUS_TOOL_META, RUBEUS_TOOL_VALUES } from "@/lib/rubeus-history/tools"
import { getRequestContext } from "@/lib/tenant"
import { rubeusHistoryService } from "@/services/rubeus-history.service"

/**
 * Per-client history of the Rubeus tools. Each save/read checks the tool's own "execute" grant and
 * that the client is within the caller's client scope.
 */

/** Keys never persisted in `params` — Rubeus credentials and session data belong to the user only. */
const SECRET_KEYS = new Set(["cookie", "cookies", "credentials", "xsrfToken", "XSRF-TOKEN", "csrf", "email", "password", "ticket"])

function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets)
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !SECRET_KEYS.has(k)).map(([k, v]) => [k, stripSecrets(v)]))
  }
  return value
}

export type RubeusClientOption = { id: string; name: string; color: string } & ClientCrmLinks

/** Active clients the user can see — feeds the mandatory "Cliente" field of the Rubeus tools. */
export async function listRubeusClients(): Promise<RubeusClientOption[]> {
  const ctx = await getRequestContext()
  const clients = (await listScopedClients(ctx.organizationId, ctx.allowedClientIds))
    .filter((c) => c.status && !c.deletedAt)
    .map((c) => ({ id: c.id, name: c.name, color: c.color, linkCrm: c.linkCrm ?? null }))
  return withCrmBranches(clients, ctx)
}

const saveSchema = z.object({
  clientId: z.string().uuid("Selecione o cliente"),
  tool: z.enum(RUBEUS_TOOL_VALUES),
  title: z.string().trim().min(1).max(300),
  params: z.record(z.string(), z.unknown()).default({}),
  result: z.unknown(),
})

export type SaveRubeusGenerationInput = z.input<typeof saveSchema>

export async function saveRubeusGeneration(input: SaveRubeusGenerationInput): Promise<{ success: true; id: string } | { success: false; error: string }> {
  const parsed = saveSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
  const { clientId, tool, title, params, result } = parsed.data
  try {
    const { organizationId, userId, allowedClientIds } = await requirePermission(RUBEUS_TOOL_META[tool].resource, "execute")
    if (!allowedClientIds.includes(clientId)) return { success: false, error: "Cliente não permitido" }
    const row = await rubeusHistoryService.create({
      organizationId,
      clientId,
      userId: userId ?? null,
      tool,
      title,
      params: stripSecrets(params) as Prisma.InputJsonValue,
      result: (result ?? null) as Prisma.InputJsonValue,
    })
    updateTag(`rubeus-history-${clientId}`)
    return { success: true, id: row.id }
  } catch (error) {
    return { success: false, error: (error as Error).message || "Falha ao salvar o histórico" }
  }
}

export type RubeusGenerationDetail = NonNullable<Awaited<ReturnType<typeof rubeusHistoryService.get>>>

/** Full entry (with `result`) — used by the history accordion and by `?history=<id>` on the tools. */
export async function getRubeusGeneration(id: string): Promise<{ success: true; generation: RubeusGenerationDetail } | { success: false; error: string }> {
  try {
    const ctx = await getRequestContext()
    const generation = await rubeusHistoryService.get(id, ctx.organizationId)
    if (!generation || !ctx.allowedClientIds.includes(generation.clientId)) return { success: false, error: "Geração não encontrada" }
    if (!hasPermission(ctx.permissions, RUBEUS_TOOL_META[generation.tool].resource, "execute")) return { success: false, error: "Sem permissão para esta ferramenta" }
    return { success: true, generation }
  } catch (error) {
    return { success: false, error: (error as Error).message || "Falha ao carregar a geração" }
  }
}

export async function deleteRubeusGeneration(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const ctx = await getRequestContext()
    const generation = await rubeusHistoryService.get(id, ctx.organizationId)
    if (!generation || !ctx.allowedClientIds.includes(generation.clientId)) return { success: false, error: "Geração não encontrada" }
    await requirePermission(RUBEUS_TOOL_META[generation.tool].resource, "execute")
    await rubeusHistoryService.delete(id, ctx.organizationId)
    updateTag(`rubeus-history-${generation.clientId}`)
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message || "Falha ao excluir" }
  }
}
