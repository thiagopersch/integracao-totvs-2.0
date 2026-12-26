"use server"

import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { isAdminScope } from "@/lib/record-access"
import { updateTag } from "@/lib/cache-invalidate"
import { auditService } from "@/services/audit.service"
import type { RecordAccessEntity } from "@/generated/prisma/client"

/**
 * Releasing records to a user (Usuários > Liberar registros). Admin only: a released record is
 * worked on like an owned one (see lib/record-access.ts). Every export is a public POST endpoint,
 * so each one guards first.
 */

const ENTITIES: RecordAccessEntity[] = [
  "MESSAGE_TEMPLATE",
  "REPORT_SCHEDULE",
  "SHEET_SYNC",
  "MAPEADOR_PROJETO",
  "RUBEUS_CREDENTIAL",
  "SHARE_LINK",
]

export type ReleasableRecord = {
  id: string
  label: string
  detail: string | null
  ownerId: string | null
  ownerName: string | null
  /** Already released to the user. */
  granted: boolean
  /** Owned by the user: always theirs, nothing to release. */
  owned: boolean
}

export type UserRecordAccessData = Record<RecordAccessEntity, ReleasableRecord[]>

async function requireAdmin() {
  const ctx = await requirePermission("users", "update")
  if (!isAdminScope(ctx)) throw new Error("Apenas administradores podem liberar registros")
  return ctx
}

type RawRecord = { id: string; label: string; detail?: string | null; ownerId: string | null }

/** Every live record of the organization for an entity: id, a label, and its owner. */
async function loadRecords(entity: RecordAccessEntity, organizationId: string): Promise<RawRecord[]> {
  const live = { organizationId, deletedAt: null }
  switch (entity) {
    case "MESSAGE_TEMPLATE": {
      const rows = await prisma.messageTemplate.findMany({
        where: live,
        orderBy: { name: "asc" },
        select: { id: true, name: true, channel: true, createdByUserId: true },
      })
      return rows.map((r) => ({ id: r.id, label: r.name, detail: r.channel, ownerId: r.createdByUserId }))
    }
    case "REPORT_SCHEDULE": {
      const rows = await prisma.demandReportSchedule.findMany({
        where: live,
        orderBy: { name: "asc" },
        select: { id: true, name: true, createdByUserId: true },
      })
      return rows.map((r) => ({ id: r.id, label: r.name, ownerId: r.createdByUserId }))
    }
    case "SHEET_SYNC": {
      const rows = await prisma.demandSheetSync.findMany({
        where: live,
        orderBy: { name: "asc" },
        select: { id: true, name: true, createdByUserId: true },
      })
      return rows.map((r) => ({ id: r.id, label: r.name, ownerId: r.createdByUserId }))
    }
    case "MAPEADOR_PROJETO": {
      const rows = await prisma.mapeadorProjeto.findMany({
        where: live,
        orderBy: { nome: "asc" },
        select: { id: true, nome: true, createdByUserId: true },
      })
      return rows.map((r) => ({ id: r.id, label: r.nome, ownerId: r.createdByUserId }))
    }
    case "RUBEUS_CREDENTIAL": {
      const rows = await prisma.rubeusCredential.findMany({
        where: live,
        orderBy: { name: "asc" },
        select: { id: true, name: true, email: true, userId: true },
      })
      return rows.map((r) => ({ id: r.id, label: r.name, detail: r.email, ownerId: r.userId }))
    }
    case "SHARE_LINK": {
      const rows = await prisma.clientShareLink.findMany({
        where: live,
        orderBy: { name: "asc" },
        select: { id: true, name: true, createdById: true, client: { select: { name: true } } },
      })
      return rows.map((r) => ({ id: r.id, label: r.name, detail: r.client.name, ownerId: r.createdById }))
    }
  }
}

async function assertTargetUser(userId: string, organizationId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null, memberships: { some: { organizationId } } },
    select: { id: true, name: true },
  })
  if (!user) throw new Error("Usuário não encontrado")
  return user
}

/** Everything that can be released, marked with what the user already has. Loaded by the "Liberar registros" page. */
export async function getUserRecordAccess(userId: string) {
  try {
    const ctx = await requireAdmin()
    const user = await assertTargetUser(userId, ctx.organizationId)
    const [grants, users, ...lists] = await Promise.all([
      prisma.recordAccess.findMany({
        where: { userId, organizationId: ctx.organizationId },
        select: { entity: true, recordId: true },
      }),
      prisma.user.findMany({ where: { memberships: { some: { organizationId: ctx.organizationId } } }, select: { id: true, name: true } }),
      ...ENTITIES.map((entity) => loadRecords(entity, ctx.organizationId)),
    ])
    const granted = new Set(grants.map((g) => `${g.entity}:${g.recordId}`))
    const nameOf = new Map(users.map((u) => [u.id, u.name]))
    const data = {} as UserRecordAccessData
    ENTITIES.forEach((entity, index) => {
      data[entity] = lists[index].map((r) => ({
        id: r.id,
        label: r.label,
        detail: r.detail ?? null,
        ownerId: r.ownerId,
        ownerName: r.ownerId ? (nameOf.get(r.ownerId) ?? null) : null,
        granted: granted.has(`${entity}:${r.id}`),
        owned: r.ownerId === userId,
      }))
    })
    return { success: true as const, data, user }
  } catch (e) {
    return { success: false as const, error: (e as Error).message }
  }
}

/** Replaces the set of records of one entity released to the user (records they own are left out). */
export async function setUserRecordAccess(userId: string, entity: RecordAccessEntity, recordIds: string[]) {
  try {
    const ctx = await requireAdmin()
    if (!ENTITIES.includes(entity)) return { success: false as const, error: "Tipo de registro inválido" }
    const target = await assertTargetUser(userId, ctx.organizationId)

    const records = await loadRecords(entity, ctx.organizationId)
    const valid = new Map(records.map((r) => [r.id, r]))
    // Only live records of this organization, never the ones the user already owns.
    const wanted = [...new Set(recordIds)].filter((id) => valid.has(id) && valid.get(id)!.ownerId !== userId)

    const current = await prisma.recordAccess.findMany({ where: { userId, entity }, select: { recordId: true } })
    const currentIds = new Set(current.map((c) => c.recordId))
    const toAdd = wanted.filter((id) => !currentIds.has(id))
    // Releases of records that no longer exist are dropped along the way.
    const toRemove = [...currentIds].filter((id) => !wanted.includes(id))

    await prisma.$transaction([
      ...(toRemove.length
        ? [prisma.recordAccess.deleteMany({ where: { userId, entity, recordId: { in: toRemove } } })]
        : []),
      ...(toAdd.length
        ? [
            prisma.recordAccess.createMany({
              data: toAdd.map((recordId) => ({
                organizationId: ctx.organizationId,
                userId,
                entity,
                recordId,
                grantedByUserId: ctx.userId,
              })),
              skipDuplicates: true,
            }),
          ]
        : []),
    ])

    if (toAdd.length || toRemove.length) {
      await auditService.log({
        action: "UPDATE",
        entity: "RecordAccess",
        entityId: userId,
        newData: { user: target.name, type: entity, released: toAdd.length, revoked: toRemove.length },
        notify: false,
      })
      // The cached template list carries the "Usuários" column and what each user sees.
      if (entity === "MESSAGE_TEMPLATE") updateTag("message_templates")
    }
    return { success: true as const, added: toAdd.length, removed: toRemove.length }
  } catch (e) {
    return { success: false as const, error: (e as Error).message }
  }
}
