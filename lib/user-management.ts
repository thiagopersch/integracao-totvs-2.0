// Who may manage which user account, shared by every action in actions/admin/users.ts. Not a
// "use server" module: these take the caller's identity as an argument.

import { prisma } from "@/lib/prisma"
import { ROLE_HIERARCHY } from "@/constants/roles"
import type { UserRoleLevel } from "@/generated/prisma/client"

const deny = (error: string) => ({ success: false as const, error })

/**
 * The `users:*` permissions alone must not reach a higher profile: resetting an admin's password
 * hands the caller the temporary password (account takeover), and each profile carries its own
 * permissions, so assigning one above the caller's is privilege escalation.
 */
export async function denyUserManagement(callerRole: string, targetUserIds: string[], nextRole?: UserRoleLevel) {
  const callerLevel = ROLE_HIERARCHY[callerRole as UserRoleLevel] ?? 0
  if (callerLevel >= ROLE_HIERARCHY.ADMIN) return null
  if (nextRole && ROLE_HIERARCHY[nextRole] > callerLevel) return deny("Você não pode atribuir um perfil acima do seu")
  if (targetUserIds.length) {
    const targets = await prisma.user.findMany({ where: { id: { in: targetUserIds } }, select: { role: true } })
    if (targets.some((t) => ROLE_HIERARCHY[t.role] > callerLevel)) {
      return deny("Você não pode alterar um usuário com perfil acima do seu")
    }
  }
  return null
}

/** Permission keys in `roleKeys` that the caller does not hold. */
export function permissionsBeyond(roleKeys: string[], callerPermissions: string[]) {
  const owned = new Set(callerPermissions)
  return [...new Set(roleKeys)].filter((key) => !owned.has(key))
}

/**
 * Custom roles are unions of permissions, so handing one out is handing out its permissions: below
 * ADMIN, a caller may only ADD a role whose permissions they hold themselves (otherwise `users:update`
 * would be a way to grant anything, or to raise one's own access). Roles the target already holds may
 * stay, so editing a user never strips what the caller could not have assigned.
 */
export async function denyRoleEscalation(
  callerRole: string,
  callerPermissions: string[],
  requestedRoleIds: string[] | undefined,
  organizationId: string,
  targetUserId?: string
) {
  if (!requestedRoleIds?.length) return null
  if ((ROLE_HIERARCHY[callerRole as UserRoleLevel] ?? 0) >= ROLE_HIERARCHY.ADMIN) return null

  const current = targetUserId
    ? await prisma.userRole.findMany({ where: { userId: targetUserId }, select: { roleId: true } })
    : []
  const held = new Set(current.map((r) => r.roleId))
  const added = requestedRoleIds.filter((id) => !held.has(id))
  if (added.length === 0) return null

  const grants = await prisma.rolePermission.findMany({
    where: { roleId: { in: added }, role: { organizationId, isSystem: false } },
    select: { permission: { select: { resource: true, action: true } } },
  })
  const keys = grants.map((g) => `${g.permission.resource}:${g.permission.action}`)
  if (permissionsBeyond(keys, callerPermissions).length > 0) {
    return deny("Você não pode atribuir um papel com permissões que você não tem")
  }
  return null
}

/**
 * Granting clients to OTHER users is deliberate (a restricted user may release any client, see
 * listAllClientsForAssignment), but nobody may widen their OWN access: `users:update` would otherwise
 * be a way to lift one's own client restriction. Reducing it, or re-sending the same list, is fine.
 * Admins are exempt, as they already manage roles and permissions.
 */
export async function denySelfClientWidening(
  callerRole: string,
  callerId: string,
  targetUserId: string,
  requestedClientIds: string[] | undefined
) {
  if (requestedClientIds === undefined || callerId !== targetUserId) return null
  if ((ROLE_HIERARCHY[callerRole as UserRoleLevel] ?? 0) >= ROLE_HIERARCHY.ADMIN) return null
  const current = await prisma.userClient.findMany({ where: { userId: callerId }, select: { clientId: true } })
  const owned = new Set(current.map((c) => c.clientId))
  if (requestedClientIds.some((id) => !owned.has(id))) {
    return deny("Você não pode liberar para si mesmo clientes que ainda não acessa")
  }
  return null
}

/**
 * Same rule for branches: someone restricted to some branches may not lift that restriction on
 * themselves (empty list) or add branches they were not given. A user with no branch restriction at
 * all can only narrow, which is fine. Admins are exempt.
 */
export async function denySelfBranchWidening(
  callerRole: string,
  callerId: string,
  targetUserId: string,
  requestedBranchIds: string[] | undefined
) {
  if (requestedBranchIds === undefined || callerId !== targetUserId) return null
  if ((ROLE_HIERARCHY[callerRole as UserRoleLevel] ?? 0) >= ROLE_HIERARCHY.ADMIN) return null
  const current = await prisma.userBranch.findMany({ where: { userId: callerId }, select: { branchId: true } })
  if (current.length === 0) return null
  const owned = new Set(current.map((b) => b.branchId))
  if (requestedBranchIds.length === 0 || requestedBranchIds.some((id) => !owned.has(id))) {
    return deny("Você não pode ampliar para si mesmo as filiais que acessa")
  }
  return null
}

/**
 * Resetting a password hands the caller the temporary one, i.e. the account. Below ADMIN that is only
 * allowed for accounts strictly under the caller's profile — a MANAGER must not take over another
 * MANAGER. Resetting one's own password is not an escalation and stays allowed.
 */
export async function denyPeerPasswordReset(callerRole: string, callerId: string, targetUserId: string) {
  const callerLevel = ROLE_HIERARCHY[callerRole as UserRoleLevel] ?? 0
  if (callerLevel >= ROLE_HIERARCHY.ADMIN || callerId === targetUserId) return null
  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { role: true } })
  if (target && ROLE_HIERARCHY[target.role] >= callerLevel) {
    return deny("Você só pode redefinir a senha de usuários com perfil abaixo do seu")
  }
  return null
}

/** Nobody locks themselves out: no deactivating/deleting your own account or changing your own profile. */
export async function denySelfLockout(
  callerId: string,
  targetUserIds: string[],
  change: { deactivating?: boolean; nextRole?: UserRoleLevel }
) {
  if (!targetUserIds.includes(callerId)) return null
  if (change.deactivating) return deny("Você não pode desativar ou excluir o próprio usuário")
  if (change.nextRole) {
    const self = await prisma.user.findUnique({ where: { id: callerId }, select: { role: true } })
    if (self && self.role !== change.nextRole) return deny("Você não pode alterar o próprio perfil")
  }
  return null
}
