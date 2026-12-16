import { prisma } from "@/lib/prisma"
import { branchScopeWhere, ClientAccessDeniedError } from "@/lib/client-access"
import type { RequestContext } from "@/lib/tenant"

/** What the registries of requesters and departments (linked to clients and branches) need from the session. */
export type RegistryScope = Pick<
  RequestContext,
  "allowedClientIds" | "unrestrictedBranchClientIds" | "allowedBranchIds"
>

export function registryScopeOf(ctx: RegistryScope): RegistryScope {
  return {
    allowedClientIds: ctx.allowedClientIds,
    unrestrictedBranchClientIds: ctx.unrestrictedBranchClientIds,
    allowedBranchIds: ctx.allowedBranchIds,
  }
}

/**
 * `where` for a row linked to clients and branches through join tables (Requester, Department): it is
 * visible when linked to at least one released client and, if it is marked in specific branches, to
 * at least one the user may see. `AND` is a key the repository's own `where` never sets, so this can
 * be passed as `extraWhere` next to the other list filters.
 */
export function linkedScopeWhere(scope: RegistryScope, clientRelation: string, branchRelation: string) {
  return {
    AND: [
      { [clientRelation]: { some: { clientId: { in: scope.allowedClientIds } } } },
      {
        OR: [
          { [branchRelation]: { none: {} } },
          {
            [branchRelation]: {
              some: {
                OR: [
                  { branchId: { in: scope.allowedBranchIds } },
                  { branch: { clientId: { in: scope.unrestrictedBranchClientIds } } },
                ],
              },
            },
          },
        ],
      },
    ],
  }
}

export const requesterScopeWhere = (scope: RegistryScope) =>
  linkedScopeWhere(scope, "requesterClients", "requesterBranches")

export const departmentScopeWhere = (scope: RegistryScope) =>
  linkedScopeWhere(scope, "departmentClients", "departmentBranches")

/** Every client id must be released to the user. */
export function assertClientIdsInScope(clientIds: string[], scope: RegistryScope) {
  const allowed = new Set(scope.allowedClientIds)
  if (clientIds.some((id) => !allowed.has(id))) throw new ClientAccessDeniedError()
}

/** Every branch id must be one the user may see (their client unrestricted, or the branch itself released). */
export async function assertBranchIdsInScope(branchIds: string[], scope: RegistryScope) {
  if (!branchIds.length) return
  const ids = [...new Set(branchIds)]
  const count = await prisma.branch.count({
    where: { id: { in: ids }, clientId: { in: scope.allowedClientIds }, ...branchScopeWhere(scope) },
  })
  if (count !== ids.length) throw new ClientAccessDeniedError()
}

/**
 * A shared record is edited by someone who sees only part of its links. The links they cannot see
 * must survive the edit (the form only submits what was visible), so they are added back.
 */
export function hiddenClientIds(currentClientIds: string[], scope: RegistryScope) {
  const allowed = new Set(scope.allowedClientIds)
  return currentClientIds.filter((id) => !allowed.has(id))
}

/** Branch links of the record that the user cannot see (a branch of a client they do not have, or one they were not released to). */
export function hiddenBranchIds(current: { branchId: string; clientId: string }[], scope: RegistryScope) {
  const unrestricted = new Set(scope.unrestrictedBranchClientIds)
  const allowed = new Set(scope.allowedBranchIds)
  const clients = new Set(scope.allowedClientIds)
  return current
    .filter((l) => !clients.has(l.clientId) || (!unrestricted.has(l.clientId) && !allowed.has(l.branchId)))
    .map((l) => l.branchId)
}
