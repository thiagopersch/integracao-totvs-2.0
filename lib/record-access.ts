import { cache } from "react"
import { prisma } from "@/lib/prisma"
import { ClientAccessDeniedError } from "@/lib/client-access"
import type { RecordAccessEntity } from "@/generated/prisma/client"

/**
 * Who sees which record of the modules that belong to a user (message templates, report rules,
 * sheet syncs, mapper projects, Rubeus accounts, share links).
 *
 * - Admins see and manage every record of the organization (they are NOT limited to what they own).
 * - Everyone else sees what they created plus the records an admin released to them (`RecordAccess`);
 *   a released record can be used, edited and deleted like an owned one.
 */
export type AccessScope = { organizationId: string; userId: string; role: string }

export type RecordUser = { id: string; name: string; owner: boolean }

/** Column that holds the owner of each entity (share links have none: they follow the client scope). */
const OWNER_COLUMN: Record<Exclude<RecordAccessEntity, "SHARE_LINK">, string> = {
  MESSAGE_TEMPLATE: "createdByUserId",
  REPORT_SCHEDULE: "createdByUserId",
  SHEET_SYNC: "createdByUserId",
  MAPEADOR_PROJETO: "createdByUserId",
  RUBEUS_CREDENTIAL: "userId",
}

export const isAdminScope = (scope: Pick<AccessScope, "role">) => scope.role === "ADMIN"

/** Pure rule behind `assertCanAccess` (kept apart so it is unit-testable without a database). */
export function canAccessRecord(input: {
  isAdmin: boolean
  userId: string
  recordId: string
  ownerId: string | null | undefined
  grantedIds: string[]
}): boolean {
  if (input.isAdmin) return true
  if (input.ownerId && input.ownerId === input.userId) return true
  return input.grantedIds.includes(input.recordId)
}

/** Records released to the user for an entity; memoized per request. */
export const grantedRecordIds = cache(async (userId: string, entity: RecordAccessEntity): Promise<string[]> => {
  const rows = await prisma.recordAccess.findMany({ where: { userId, entity }, select: { recordId: true } })
  return rows.map((row) => row.recordId)
})

/**
 * Prisma `where` fragment for the rows the caller may see: `{}` for admins; otherwise owned or
 * released. Spread it into the query's `where`; it only uses `AND`, so it never clobbers the
 * `OR` of a search filter.
 */
export async function visibleWhere<W = Record<string, unknown>>(
  scope: AccessScope,
  entity: Exclude<RecordAccessEntity, "SHARE_LINK">
): Promise<W> {
  if (isAdminScope(scope)) return {} as W
  const ids = await grantedRecordIds(scope.userId, entity)
  const owned = { [OWNER_COLUMN[entity]]: scope.userId }
  return { AND: [{ OR: ids.length ? [owned, { id: { in: ids } }] : [owned] }] } as W
}

/** Throws unless the caller is an admin, owns the row, or was released it. */
export async function assertCanAccess(
  scope: AccessScope,
  entity: RecordAccessEntity,
  row: { id: string; ownerId: string | null | undefined }
) {
  const admin = isAdminScope(scope)
  const ok = canAccessRecord({
    isAdmin: admin,
    userId: scope.userId,
    recordId: row.id,
    ownerId: row.ownerId,
    grantedIds: admin ? [] : await grantedRecordIds(scope.userId, entity),
  })
  if (!ok) throw new ClientAccessDeniedError()
}

/**
 * Owner first, then the users the record was released to — what the "Usuários" column shows.
 * `extraUserIds` adds users who reach the record another way (share links: whoever has the client).
 */
export async function listRecordUsers(
  organizationId: string,
  entity: RecordAccessEntity,
  records: { id: string; ownerId?: string | null; extraUserIds?: string[] }[]
): Promise<Map<string, RecordUser[]>> {
  const result = new Map<string, RecordUser[]>()
  if (records.length === 0) return result

  const grants = await prisma.recordAccess.findMany({
    where: { organizationId, entity, recordId: { in: records.map((r) => r.id) } },
    select: { recordId: true, userId: true },
  })
  const grantedBy = new Map<string, string[]>()
  for (const grant of grants) grantedBy.set(grant.recordId, [...(grantedBy.get(grant.recordId) ?? []), grant.userId])

  const userIds = new Set<string>()
  for (const record of records) {
    if (record.ownerId) userIds.add(record.ownerId)
    for (const id of grantedBy.get(record.id) ?? []) userIds.add(id)
    for (const id of record.extraUserIds ?? []) userIds.add(id)
  }
  const users = userIds.size
    ? await prisma.user.findMany({
        where: { id: { in: [...userIds] }, deletedAt: null, memberships: { some: { organizationId } } },
        select: { id: true, name: true },
      })
    : []
  const nameOf = new Map(users.map((u) => [u.id, u.name]))

  for (const record of records) {
    const ordered: RecordUser[] = []
    const seen = new Set<string>()
    const push = (id: string | null | undefined, owner: boolean) => {
      if (!id || seen.has(id) || !nameOf.has(id)) return
      seen.add(id)
      ordered.push({ id, name: nameOf.get(id)!, owner })
    }
    push(record.ownerId, true)
    for (const id of grantedBy.get(record.id) ?? []) push(id, false)
    for (const id of record.extraUserIds ?? []) push(id, false)
    result.set(
      record.id,
      ordered.sort((a, b) => Number(b.owner) - Number(a.owner) || a.name.localeCompare(b.name, "pt-BR"))
    )
  }
  return result
}
