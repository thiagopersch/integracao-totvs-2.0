// Cached reads used by Server Components. Deliberately NOT a "use server" module: every export of a
// "use server" file is a public POST endpoint, and these take organizationId/allowedClientIds as
// trusted arguments (a requirement of "use cache", which can't read the session) — exposing them
// would let a caller read another tenant's data. Callers resolve the request context first.

import { cacheTag } from "next/cache"
import { userService } from "@/services/user.service"
import type { ListParams } from "@/types/common"

/** Not cached: users change their own record (forced reset, name, password) and the edit form saves
 *  what this list shows — a stale row would put old values back. */
export async function listUsers(
  params: ListParams,
  organizationId: string,
  /** Who is looking: a non-admin only sees the clients/branches of each user that they have too. */
  viewer: { role: string; allowedClientIds: string[] }
) {
  const result = await userService.list(params, organizationId)
  const ids = result.data.map((u) => u.id)
  const [allowedClientsByUser, allowedBranchesByUser, extraRolesByUser] = await Promise.all([
    userService.getAllowedClientsForUsers(ids, organizationId),
    userService.getAllowedBranchesForUsers(ids, organizationId),
    userService.getExtraRolesForUsers(ids, organizationId),
  ])
  const visible = viewer.role === "ADMIN" ? null : new Set(viewer.allowedClientIds)
  return {
    ...result,
    data: result.data.map((u) => ({
      ...u,
      allowedClients: (allowedClientsByUser[u.id] ?? []).filter((c) => !visible || visible.has(c.id)),
      allowedBranches: (allowedBranchesByUser[u.id] ?? []).filter((b) => !visible || visible.has(b.clientId)),
      extraRoles: extraRolesByUser[u.id] ?? [],
    })),
  }
}

export async function getUserById(id: string, organizationId: string) {
  "use cache"
  cacheTag(`user-${id}`)
  return userService.getById(id, organizationId)
}

export async function getUserClientIds(userId: string) {
  "use cache"
  cacheTag(`user-clients-${userId}`)
  return userService.getAllowedClientIds(userId)
}
