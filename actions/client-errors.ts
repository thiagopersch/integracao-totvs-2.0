"use server"

// The "Erros" tab of the client dashboard. Needs the dashboard grant plus the log analysis one.

import { membersOf } from "@/lib/membership"
import { z } from "zod"
import { appDaysRange, lastAppDays, toInstantRange } from "@/lib/app-time"
import { requireClientDashboard } from "@/lib/client-dashboard-guard"
import { periodToDateRange, type Period } from "@/lib/period"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limiter"
import { errorExplainService } from "@/services/error-explain.service"
import { auditService } from "@/services/audit.service"
import { rubeusErrorGroupService } from "@/services/rubeus-error-group.service"

const DEFAULT_WINDOW_DAYS = 30
const GRANT: [string, string] = ["ps_log_analysis", "execute"]

const periodSchema = z
  .object({ year: z.number().int().min(2000).max(2999), month: z.number().int().min(1).max(12).optional() })
  .nullable()

/** The date filter of the grouped errors: both days included. */
const daysSchema = z.object({ from: z.iso.date(), to: z.iso.date() }).optional()

export type ErrorDays = NonNullable<z.infer<typeof daysSchema>>

const statusSchema = z
  .object({
    groupIds: z.array(z.string().uuid()).min(1, "Nenhum erro selecionado").max(500),
    status: z.enum(["NEW", "ANALYSING", "RESOLVED", "IGNORED"]).optional(),
    note: z.string().trim().max(2000, "Anotação: máximo de 2000 caracteres").optional(),
    /** "" removes the current person in charge; absent keeps it. */
    assigneeId: z.union([z.string().uuid(), z.literal("")]).optional(),
  })
  .refine((d) => d.status || d.note || d.assigneeId !== undefined, "Escolha uma situação ou escreva uma anotação")

/** Who can be in charge of an error of this client: administrators and users released for it. */
function assigneeWhere(organizationId: string, clientId: string) {
  return { ...membersOf(organizationId), OR: [{ memberships: { some: { organizationId, role: "ADMIN" as const } } }, { allowedClients: { some: { clientId } } }] }
}

export async function listClientErrorAssignees(clientId: string) {
  const ctx = await requireClientDashboard(clientId, GRANT)
  return prisma.user.findMany({ where: assigneeWhere(ctx.organizationId, clientId), select: { id: true, name: true }, orderBy: { name: "asc" } })
}

/** `days`, when given, takes the place of the period. */
export async function getClientErrors(clientId: string, periodInput: Period | null, days?: ErrorDays) {
  const ctx = await requireClientDashboard(clientId, GRANT)
  const period = periodSchema.catch(null).parse(periodInput)
  const calendar = periodToDateRange(period)
  const custom = daysSchema.parse(days)
  const range = custom
    ? appDaysRange(custom.from, custom.to)
    : calendar
      ? toInstantRange(calendar)
      : lastAppDays(DEFAULT_WINDOW_DAYS)
  const data = await rubeusErrorGroupService.dashboard(ctx.organizationId, clientId, range)
  return { ...data, windowLabel: period ? null : `Últimos ${DEFAULT_WINDOW_DAYS} dias` }
}

export type ClientErrors = Awaited<ReturnType<typeof getClientErrors>>

export async function getClientErrorGroup(clientId: string, groupId: string, days?: ErrorDays) {
  const ctx = await requireClientDashboard(clientId, GRANT)
  const custom = daysSchema.parse(days)
  return rubeusErrorGroupService.detail(
    ctx.organizationId,
    clientId,
    z.string().uuid().parse(groupId),
    custom && appDaysRange(custom.from, custom.to)
  )
}

export type ClientErrorGroup = NonNullable<Awaited<ReturnType<typeof getClientErrorGroup>>>

export async function explainClientError(clientId: string, groupId: string) {
  const ctx = await requireClientDashboard(clientId, GRANT)
  const group = await prisma.rubeusErrorGroup.findFirst({
    where: { id: z.string().uuid().parse(groupId), organizationId: ctx.organizationId, clientId },
    select: { id: true, title: true, categoriesTitle: true },
  })
  if (!group) return { success: false as const, error: "Erro não encontrado" }
  if (!(await rateLimit(`explain-error:${ctx.userId}`, 60_000, 6)).allowed) {
    return { success: false as const, error: "Muitos pedidos seguidos. Aguarde um minuto." }
  }
  try {
    const explanation = await errorExplainService.explain(ctx.organizationId, { title: group.title, category: group.categoriesTitle })
    await auditService.log({
      action: "UPDATE",
      entity: "RubeusErrorGroup",
      entityId: group.id,
      newData: { clientId, explainedByAi: true },
      notify: false,
    })
    return { success: true as const, explanation }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function setClientErrorStatus(clientId: string, input: unknown) {
  const ctx = await requireClientDashboard(clientId, GRANT)
  const parsed = statusSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
  const user = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } })
  const { groupIds, status, note, assigneeId } = parsed.data
  let assignee: { id: string; name: string } | null | undefined = assigneeId === "" ? null : undefined
  if (assigneeId) {
    const found = await prisma.user.findFirst({
      where: { id: assigneeId, ...assigneeWhere(ctx.organizationId, clientId) },
      select: { id: true, name: true },
    })
    if (!found) return { success: false as const, error: "Responsável não encontrado" }
    assignee = found
  }
  const changed = await rubeusErrorGroupService.setStatus(ctx.organizationId, clientId, groupIds, {
    status,
    note,
    assignee,
    userName: user?.name ?? ctx.email,
  })
  if (changed) {
    await auditService.log({
      action: "UPDATE",
      entity: "RubeusErrorGroup",
      entityId: groupIds[0],
      newData: { clientId, groups: changed, status, note, assigneeId },
      notify: false,
    })
  }
  return { success: true as const, changed }
}
