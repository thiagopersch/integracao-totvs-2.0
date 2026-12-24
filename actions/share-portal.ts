"use server"

// Public endpoints of the client portal: the visitor is whoever holds a share link's session cookie.
// Every export resolves that cookie against the database first and takes organization and client from
// it, never from the input.

import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"
import { rateLimit } from "@/lib/rate-limiter"
import { ShareAccessError, getShareContext, requireShareFeature } from "@/lib/share/context"
import type { ShareFeature } from "@/lib/share/features"
import { closedPeriods } from "@/lib/closing-periods"
import { clientMessageSchema, closingDecisionSchema, newRequestSchema } from "@/schemas/client-request.schema"
import { contractClosingService } from "@/services/contract-closing.service"
import { notificationService } from "@/services/notification.service"

type Result = { success: true } | { success: false; error: string }
const fail = (error: string): Result => ({ success: false, error })

async function visitor(publicId: string, feature: ShareFeature) {
  const ctx = await getShareContext(publicId)
  requireShareFeature(ctx, feature)
  const limit = await rateLimit(`share-write:${ctx.linkId}`, 60 * 60_000, 30)
  if (!limit.allowed) throw new Error("Muitos envios em pouco tempo. Tente novamente mais tarde.")
  return ctx
}

async function guarded(run: () => Promise<Result>): Promise<Result> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof ShareAccessError) return fail("Link indisponível")
    logger.error("share portal action failed", { error: (error as Error).message })
    return fail((error as Error).message.startsWith("Muitos") ? (error as Error).message : "Não foi possível enviar")
  }
}

/** The team hears about it; a failed notification must not lose what the client sent. */
async function notify(ctx: { organizationId: string; clientId: string }, title: string, body: string) {
  try {
    await notificationService.broadcastForEvent(ctx.organizationId, { clientId: ctx.clientId }, { type: "CLIENT_REQUEST", title, body })
  } catch (error) {
    logger.warn("client request notification failed", { error: (error as Error).message })
  }
}

export async function openClientRequest(publicId: string, input: unknown): Promise<Result> {
  return guarded(async () => {
    const ctx = await visitor(publicId, "REQUESTS")
    const parsed = newRequestSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    await prisma.clientRequest.create({
      data: { ...parsed.data, organizationId: ctx.organizationId, clientId: ctx.clientId, linkId: ctx.linkId },
    })
    await notify(ctx, "Nova solicitação de cliente", `${parsed.data.authorName}: ${parsed.data.title}`)
    return { success: true }
  })
}

export async function commentClientRequest(publicId: string, input: unknown): Promise<Result> {
  return guarded(async () => {
    const ctx = await visitor(publicId, "REQUESTS")
    const parsed = clientMessageSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const { requestId, authorName, body } = parsed.data
    const request = await prisma.clientRequest.findFirst({
      where: { id: requestId, organizationId: ctx.organizationId, clientId: ctx.clientId },
      select: { id: true, title: true },
    })
    if (!request) return fail("Solicitação não encontrada")
    await prisma.clientRequestMessage.create({ data: { requestId, authorName, body } })
    await notify(ctx, "Comentário de cliente", `${authorName} comentou em "${request.title}"`)
    return { success: true }
  })
}

export async function decideClosing(publicId: string, input: unknown): Promise<Result> {
  return guarded(async () => {
    const ctx = await visitor(publicId, "CLOSING")
    const parsed = closingDecisionSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const month = closedPeriods(3).find((p) => p.period === parsed.data.period)
    if (!month) return fail("Mês indisponível")
    // The hours recorded with the answer are the server's, never the browser's.
    const [row] = await contractClosingService.build(ctx.organizationId, month, [ctx.clientId])
    if (!row) return fail("Não há fechamento neste mês")
    const { period, approved, authorName, note } = parsed.data
    await prisma.clientClosingDecision.create({
      data: { organizationId: ctx.organizationId, clientId: ctx.clientId, linkId: ctx.linkId, period, approved, authorName, note: note || null, usedHours: row.usedHours },
    })
    await notify(ctx, approved ? "Horas aprovadas pelo cliente" : "Horas contestadas pelo cliente", `${authorName} · ${row.clientName} · ${period}${note ? `: ${note.slice(0, 200)}` : ""}`)
    return { success: true }
  })
}
