import { prisma } from "@/lib/prisma"

/**
 * What a user can see, resolved from the database on each request (never stored in the session
 * cookie, so a change of access applies at once and the token stays small).
 *
 * - Admins see every active client of the organization.
 * - Everyone else sees the clients released to them (`UserClient`).
 * - Branches: a client with no `UserBranch` row for the user means "every branch of that client";
 *   one or more rows restrict the user to those branches of that client.
 */
export type UserScope = {
  isAdmin: boolean
  allowedClientIds: string[]
  /** Released clients where the user is not restricted to specific branches. */
  unrestrictedBranchClientIds: string[]
  /** Branches the user is restricted to, inside the clients that have a restriction. */
  allowedBranchIds: string[]
}

export type BranchLink = { branchId: string; clientId: string; deleted: boolean }

/** Pure rule behind `resolveUserScope` (kept apart so it is unit-testable without a database). */
export function computeBranchScope(
  allowedClientIds: string[],
  links: BranchLink[]
): Pick<UserScope, "unrestrictedBranchClientIds" | "allowedBranchIds"> {
  const released = new Set(allowedClientIds)
  // A link to a client the user cannot see grants nothing and restricts nothing.
  const relevant = links.filter((link) => released.has(link.clientId))
  const restricted = new Set(relevant.map((link) => link.clientId))
  return {
    unrestrictedBranchClientIds: allowedClientIds.filter((id) => !restricted.has(id)),
    allowedBranchIds: relevant.filter((link) => !link.deleted).map((link) => link.branchId),
  }
}

export async function resolveUserScope(input: {
  userId: string
  organizationId: string
  role: string
  /** Clients released to the user (the session/token value). */
  releasedClientIds: string[]
}): Promise<UserScope> {
  const isAdmin = input.role === "ADMIN"

  if (isAdmin) {
    const clients = await prisma.client.findMany({
      where: { organizationId: input.organizationId, deletedAt: null },
      select: { id: true },
    })
    const allowedClientIds = clients.map((client) => client.id)
    return { isAdmin, allowedClientIds, unrestrictedBranchClientIds: allowedClientIds, allowedBranchIds: [] }
  }

  const rows = input.releasedClientIds.length
    ? await prisma.userBranch.findMany({
        where: { userId: input.userId },
        select: { branchId: true, branch: { select: { clientId: true, deletedAt: true } } },
      })
    : []
  const links = rows.map((row) => ({
    branchId: row.branchId,
    clientId: row.branch.clientId,
    deleted: row.branch.deletedAt !== null,
  }))

  return { isAdmin, allowedClientIds: input.releasedClientIds, ...computeBranchScope(input.releasedClientIds, links) }
}
