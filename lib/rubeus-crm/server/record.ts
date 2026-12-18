import { prisma } from "@/lib/prisma"
import { logAndNotifyFailure } from "@/lib/ps-docs/api-helpers"
import type { CrmSearchMode } from "@/lib/rubeus-crm/types"
import type { RequestContext } from "@/lib/tenant"
import { CrmError } from "./errors"

/**
 * Every consultation lands in `RubeusCrmSearch` (who, when, which CRM, what kind, how it went). The
 * `criteria` is already masked by the caller — the history never becomes a copy of the CRM's data.
 * Writing it is best-effort: a failure here must not hide a result the user asked for.
 */
export async function recordCrmQuery(args: {
  ctx: Pick<RequestContext, "organizationId" | "userId">
  clientId: string
  channelId?: string | null
  mode: CrmSearchMode
  criteria: Record<string, unknown>
  resultCount?: number
  startedAt: number
  error?: unknown
  linkCrm?: string | null
}) {
  const { ctx, error } = args
  try {
    const user = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } })
    await prisma.rubeusCrmSearch.create({
      data: {
        organizationId: ctx.organizationId,
        clientId: args.clientId,
        channelId: args.channelId ?? null,
        userId: ctx.userId,
        userName: user?.name ?? "Usuário",
        mode: args.mode,
        criteria: args.criteria as object,
        resultCount: args.resultCount ?? null,
        success: !error,
        errorKind: error ? (error instanceof CrmError ? error.kind : "upstream") : null,
        durationMs: Math.max(Date.now() - args.startedAt, 0),
      },
    })
  } catch (e) {
    console.error("[RUBEUS_CRM] Falha ao registrar o histórico de consulta (não bloqueante):", (e as Error).name)
  }
  // Only failures that are not the user's doing notify the team (same rule as the Rubeus account login).
  if (error instanceof CrmError && (error.kind === "upstream" || error.kind === "rate_limited")) {
    await logAndNotifyFailure({
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      integration: "RUBEUS",
      url: `rubeus-crm/${args.mode.toLowerCase()}`,
      method: "POST",
      idPs: args.clientId,
      error,
    })
  }
}
