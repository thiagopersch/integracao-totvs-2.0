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
  // The general administrator sees every organization: only they change their own account, or their
  // organization's admins could reset its password and take that access.
  if (targetUserIds.length) {
    const platform = await prisma.user.findMany({ where: { id: { in: targetUserIds }, isPlatformAdmin: true }, select: { id: true } })
    if (platform.length) {
      // Loaded only here: lib/tenant pulls the whole auth stack.
      const { getRequestContext } = await import("@/lib/tenant")
      const { userId } = await getRequestContext()
      if (platform.some((u) => u.id !== userId)) return deny("Só o próprio administrador geral pode alterar essa conta")
    }
  }
  const callerLevel = ROLE_HIERARCHY[callerRole as UserRoleLevel] ?? 0
  if (callerLevel >= ROLE_HIERARCHY.ADMIN) return null
  if (nextRole && ROLE_HIERARCHY[nextRole] > callerLevel) return deny("Você não pode atribuir um perfil acima do seu")
  if (targetUserIds.length) {
    const targets = await prisma.user.findMany({
      where: { id: { in: targetUserIds } },
      select: { role: true, memberships: { select: { role: true } } },
    })
    // The highest profile the account holds anywhere.
    if (targets.some((t) => [t, ...(t.memberships ?? [])].some((m) => ROLE_HIERARCHY[m.role] > callerLevel))) {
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
 * Nobody may widen their OWN access: `users:update` would otherwise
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
 * Below ADMIN, a caller only grants or removes clients and branches of their own scope. What the
 * target already has outside it is kept as it is (the caller cannot even see it). `undefined` lists
 * (the form did not edit them) stay `undefined`.
 */
export async function keepHiddenAccess(
  caller: { role: string; allowedClientIds: string[] },
  targetUserId: string | null,
  requested: { clientIds?: string[]; branchIds?: string[] }
) {
  if ((ROLE_HIERARCHY[caller.role as UserRoleLevel] ?? 0) >= ROLE_HIERARCHY.ADMIN) return requested
  const own = new Set(caller.allowedClientIds)
  let { clientIds, branchIds } = requested
  if (clientIds) {
    const current = targetUserId
      ? await prisma.userClient.findMany({ where: { userId: targetUserId }, select: { clientId: true } })
      : []
    clientIds = [...new Set([...clientIds.filter((id) => own.has(id)), ...current.map((c) => c.clientId).filter((id) => !own.has(id))])]
  }
  if (branchIds) {
    const [picked, current] = await Promise.all([
      prisma.branch.findMany({ where: { id: { in: branchIds }, clientId: { in: caller.allowedClientIds } }, select: { id: true } }),
      targetUserId
        ? prisma.userBranch.findMany({
            where: { userId: targetUserId, branch: { clientId: { notIn: caller.allowedClientIds } } },
            select: { branchId: true },
          })
        : [],
    ])
    branchIds = [...picked.map((b) => b.id), ...current.map((b) => b.branchId)]
  }
  return { clientIds, branchIds }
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
