"use server"

import { isPlatformAdmin } from "@/lib/platform-admin"
import { accessByModule } from "@/lib/permission-summary"
import { updateTag } from "@/lib/cache-invalidate"
import { prisma } from "@/lib/prisma"
import { visibleNavGroups } from "@/lib/nav-items"
import { twoFactorService } from "@/services/two-factor.service"
import { userService } from "@/services/user.service"
import { auditService } from "@/services/audit.service"
import { createUserSchema, updateUserSchema } from "@/schemas/user.schema"
import { requirePermission } from "@/lib/rbac"
import { hasPermission } from "@/lib/permissions"
import { formatBlockingReferences } from "@/lib/entity-relations"
import { generateTemporaryPassword } from "@/lib/password-generator"
import {
  denyUserManagement,
  denySelfLockout,
  denySelfClientWidening,
  denySelfBranchWidening,
  denyPeerPasswordReset,
  denyRoleEscalation,
  keepHiddenAccess,
} from "@/lib/user-management"

/** Branches the user form offers (grouped by client there); same grant as releasing clients. */
export async function listAllBranchesForAssignment() {
  const { organizationId, role, allowedClientIds } = await requirePermission("users", "update")
  const branches = await userService.listBranchesForAssignment(organizationId)
  return role === "ADMIN" ? branches : branches.filter((b) => allowedClientIds.includes(b.clientId))
}

export async function setUserClients(userId: string, clientIds: string[]) {
  const { organizationId, role, userId: callerId, allowedClientIds } = await requirePermission("users", "update")
  const denied =
    (await denyUserManagement(role, [userId])) ?? (await denySelfClientWidening(role, callerId, userId, clientIds))
  if (denied) return denied
  try {
    const access = await keepHiddenAccess({ role, allowedClientIds }, userId, { clientIds })
    const validIds = await userService.setAllowedClients(userId, access.clientIds!, organizationId)
    await auditService.log({
      action: "UPDATE",
      entity: "UserClient",
      entityId: userId,
      newData: { clientIds: validIds },
    })
    updateTag("users")
    updateTag(`user-clients-${userId}`)
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

/** The user form only sends client access when the caller may release it. */
function readClientIds(formData: FormData) {
  return formData.has("clientIdsProvided") ? (formData.getAll("clientIds") as string[]) : undefined
}

/** Same marker idea for branch restrictions: absent = this form doesn't edit them. */
function readBranchIds(formData: FormData) {
  return formData.has("branchIdsProvided") ? (formData.getAll("branchIds") as string[]) : undefined
}

/** Same marker idea for the custom roles: absent = this form doesn't edit them. */
function readExtraRoleIds(formData: FormData) {
  return formData.has("extraRoleIdsProvided") ? (formData.getAll("extraRoleIds") as string[]) : undefined
}

export async function createUser(formData: FormData) {
  const { organizationId, role: callerRole, permissions, allowedClientIds } = await requirePermission("users", "create")
  const data = {
    name: formData.get("name") as string,
    email: formData.get("email") as string,
    password: formData.get("password") as string,
    role: formData.get("role") as string,
    status: formData.get("status") === "true",
    changePassword: formData.get("changePassword") === "true",
    clientIds: readClientIds(formData),
    branchIds: readBranchIds(formData),
    extraRoleIds: readExtraRoleIds(formData),
  }

  const parsed = createUserSchema.safeParse(data)
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors }
  }
  const deniedRole = await denyUserManagement(callerRole, [], parsed.data.role)
  if (deniedRole) return deniedRole
  // Releasing clients is an "update" grant, as in setUserClients.
  if ((parsed.data.clientIds || parsed.data.branchIds) && !hasPermission(permissions, "users", "update")) {
    return { success: false, error: "Sem permissão para liberar clientes" }
  }
  // Assigning roles is an "update" grant too, and never goes beyond what the caller holds.
  if (parsed.data.extraRoleIds && !hasPermission(permissions, "users", "update")) {
    return { success: false, error: "Sem permissão para atribuir papéis" }
  }
  const deniedRoles = await denyRoleEscalation(callerRole, permissions, parsed.data.extraRoleIds, organizationId)
  if (deniedRoles) return deniedRoles

  try {
    const access = await keepHiddenAccess({ role: callerRole, allowedClientIds }, null, parsed.data)
    const user = await userService.create({ ...parsed.data, ...access }, organizationId)
    await auditService.log({
      action: "CREATE",
      entity: "User",
      entityId: user.id,
      newData: {
        name: user.name,
        email: user.email,
        role: user.role,
        clientIds: parsed.data.clientIds,
        branchIds: parsed.data.branchIds,
        extraRoleIds: parsed.data.extraRoleIds,
      },
    })
    updateTag("users")
    return { success: true, data: user }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

/** The general administrator never receives credentials of organizations other than their own. */
async function denyForeignSecrets(callerId: string, organizationId: string) {
  if (!(await isPlatformAdmin(callerId))) return null
  const self = await prisma.user.findUnique({ where: { id: callerId }, select: { organizationId: true } })
  if (self?.organizationId === organizationId) return null
  return { success: false as const, error: "O administrador geral não redefine senhas de outras organizações. A pessoa usa “Esqueci minha senha”." }
}

export async function updateUser(id: string, formData: FormData) {
  const { organizationId, role: callerRole, userId, permissions, allowedClientIds } = await requirePermission("users", "update")
  const data = {
    name: formData.get("name") as string,
    email: formData.get("email") as string,
    role: formData.get("role") as string,
    status: formData.get("status") === "true",
    changePassword: formData.has("changePassword") ? formData.get("changePassword") === "true" : undefined,
    clientIds: readClientIds(formData),
    branchIds: readBranchIds(formData),
    extraRoleIds: readExtraRoleIds(formData),
  }

  const parsed = updateUserSchema.safeParse(data)
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors }
  }
  const denied =
    (await denyUserManagement(callerRole, [id], parsed.data.role)) ??
    (await denySelfLockout(userId, [id], { deactivating: parsed.data.status === false, nextRole: parsed.data.role })) ??
    (await denySelfClientWidening(callerRole, userId, id, parsed.data.clientIds)) ??
    (await denySelfBranchWidening(callerRole, userId, id, parsed.data.branchIds)) ??
    (await denyRoleEscalation(callerRole, permissions, parsed.data.extraRoleIds, organizationId, id))
  if (denied) return denied

  try {
    const oldUser = await userService.getById(id, organizationId)
    const access = await keepHiddenAccess({ role: callerRole, allowedClientIds }, id, parsed.data)
    const user = await userService.update(id, { ...parsed.data, ...access }, organizationId)
    await auditService.log({
      action: "UPDATE",
      entity: "User",
      entityId: id,
      oldData: oldUser ? { name: oldUser.name, email: oldUser.email, role: oldUser.role } : undefined,
      newData: {
        name: user.name,
        email: user.email,
        role: user.role,
        clientIds: parsed.data.clientIds,
        branchIds: parsed.data.branchIds,
        extraRoleIds: parsed.data.extraRoleIds,
      },
    })
    updateTag("users")
    updateTag(`user-${id}`)
    updateTag(`user-clients-${id}`)
    return { success: true, data: user }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

export async function deleteUser(id: string) {
  const { organizationId, role, userId } = await requirePermission("users", "delete")
  const denied = (await denyUserManagement(role, [id])) ?? (await denySelfLockout(userId, [id], { deactivating: true }))
  if (denied) return denied
  try {
    const oldUser = await userService.getById(id, organizationId)
    await userService.softDelete(id, organizationId)
    await auditService.log({
      action: "DELETE",
      entity: "User",
      entityId: id,
      oldData: oldUser ? { name: oldUser.name, email: oldUser.email } : undefined,
    })
    updateTag("users")
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

export async function restoreUser(id: string) {
  const { organizationId, role } = await requirePermission("users", "update")
  const denied = await denyUserManagement(role, [id])
  if (denied) return denied
  try {
    await userService.restore(id, organizationId)
    await auditService.log({ action: "RESTORE", entity: "User", entityId: id })
    updateTag("users")
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

export async function setUserStatus(id: string, status: boolean) {
  const { organizationId, role, userId } = await requirePermission("users", "update")
  const denied =
    (await denyUserManagement(role, [id])) ?? (await denySelfLockout(userId, [id], { deactivating: !status }))
  if (denied) return denied
  try {
    await userService.setStatus(id, status, organizationId)
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "User", entityId: id })
    updateTag("users")
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

export async function bulkDeleteUsers(ids: string[]) {
  const { organizationId, userId, role } = await requirePermission("users", "delete")
  const denied = (await denyUserManagement(role, ids)) ?? (await denySelfLockout(userId, ids, { deactivating: true }))
  if (denied) return denied
  try {
    const result = await userService.bulkSoftDelete(ids, organizationId)
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "User",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      })
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("User", result.blocked, organizationId, userId)
    }
    updateTag("users")
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

export async function resetUserPassword(id: string) {
  const { organizationId, role, userId } = await requirePermission("users", "update")
  const denied =
    (await denyUserManagement(role, [id])) ??
    (await denyPeerPasswordReset(role, userId, id)) ??
    (await denyForeignSecrets(userId, organizationId))
  if (denied) return denied
  try {
    const temporaryPassword = generateTemporaryPassword()
    await userService.resetPassword(id, temporaryPassword, organizationId)
    await auditService.log({ action: "RESET_PASSWORD", entity: "User", entityId: id })
    updateTag("users")
    updateTag(`user-${id}`)
    return { success: true, temporaryPassword }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

export async function bulkRestoreUsers(ids: string[]) {
  const { organizationId, role } = await requirePermission("users", "update")
  const denied = await denyUserManagement(role, ids)
  if (denied) return denied
  try {
    const count = await userService.bulkRestore(ids, organizationId)
    await auditService.log({
      action: "BULK_RESTORE",
      entity: "User",
      entityId: ids.join(","),
      newData: { count },
    })
    updateTag("users")
    return { success: true, count }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

/** For someone who lost the phone: the next login asks only for what the policy requires. */
export async function removeUserTwoFactor(id: string) {
  const { organizationId, role, userId } = await requirePermission("users", "update")
  const denied = (await denyUserManagement(role, [id])) ?? (await denyPeerPasswordReset(role, userId, id))
  if (denied) return denied
  try {
    const memberships = await prisma.userOrganization.findMany({ where: { userId: id }, select: { organizationId: true } })
    if (!memberships.some((m) => m.organizationId === organizationId)) return { success: false, error: "Usuário não encontrado" }
    if (memberships.length > 1) return { success: false, error: "Essa conta é usada em mais de uma organização: só a própria pessoa desativa a verificação em duas etapas" }
    await twoFactorService.remove(id)
    await auditService.log({ action: "UPDATE", entity: "User", entityId: id, organizationId, userId, newData: { twoFactor: null } })
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

/** What the user sees, read-only: menus, permissions and clients, as their session would get them. */
export async function getUserAccess(id: string) {
  const { organizationId, role } = await requirePermission("users", "update")
  const denied = await denyUserManagement(role, [id])
  if (denied) return { success: false as const, error: denied.error }
  const user = await prisma.user.findFirst({
    where: { id, deletedAt: null, memberships: { some: { organizationId } } },
    select: {
      userRoles: { where: { role: { organizationId } }, select: { role: { select: { name: true, rolePermissions: { select: { permission: true } } } } } },
      allowedClients: { where: { client: { organizationId } }, select: { client: { select: { name: true } } } },
    },
  })
  if (!user) return { success: false as const, error: "Usuário não encontrado" }
  const permissions = [
    ...new Set(user.userRoles.flatMap((u) => u.role.rolePermissions.map((p) => `${p.permission.resource}:${p.permission.action}`))),
  ]
  return {
    success: true as const,
    roles: user.userRoles.map((u) => u.role.name),
    clients: user.allowedClients.map((c) => c.client.name).sort((a, b) => a.localeCompare(b, "pt-BR")),
    permissions,
    menu: visibleNavGroups(permissions).map((g) => ({ label: g.label, items: g.items.map((i) => i.label) })),
    modules: accessByModule(permissions),
  }
}
