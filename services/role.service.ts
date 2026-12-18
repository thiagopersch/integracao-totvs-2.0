import { prisma } from "@/lib/prisma"
import type { CreateRoleInput, UpdateRoleInput } from "@/schemas/role.schema"
import { PERMISSIONS, RESOURCE_LABELS } from "@/config/permissions"

import { placementOf } from "@/lib/permission-catalog"
import { permissionsBeyond } from "@/lib/user-management"

const PERMISSION_NAMES = new Map(PERMISSIONS.map((p) => [`${p.resource}:${p.action}`, p.name]))
const CATALOG_INDEX = new Map(PERMISSIONS.map((p, index) => [`${p.resource}:${p.action}`, index]))
const catalogRank = (p: { resource: string; action: string }) =>
  CATALOG_INDEX.get(`${p.resource}:${p.action}`) ?? Number.MAX_SAFE_INTEGER

export const roleService = {
  async list(organizationId: string) {
    const roles = await prisma.role.findMany({
      where: { organizationId, deletedAt: null },
      // Totals are counted in the database; the grants are read only for their resource, to tell
      // which sidebar modules the role reaches.
      include: {
        _count: { select: { rolePermissions: true, userRoles: true } },
        rolePermissions: { select: { permission: { select: { resource: true } } } },
      },
      orderBy: { name: "asc" },
    })
    return roles.map(({ rolePermissions, ...role }) => {
      const modules = new Map<string, number>()
      for (const rp of rolePermissions) {
        const resource = rp.permission.resource
        const placement = placementOf(resource, RESOURCE_LABELS[resource] || resource)
        modules.set(placement.module, Math.min(modules.get(placement.module) ?? Infinity, placement.order))
      }
      // Sidebar order, like the permission tree.
      return { ...role, modules: [...modules.entries()].sort((a, b) => a[1] - b[1]).map(([module]) => module) }
    })
  },

  /** Custom roles that can be added to a user. Below ADMIN a role is only assignable when the caller
   *  holds all of its permissions (see `denyRoleEscalation`); the others are listed but locked. */
  async listForAssignment(organizationId: string, callerPermissions: string[], callerIsAdmin: boolean) {
    const roles = await prisma.role.findMany({
      where: { organizationId, isSystem: false, deletedAt: null },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        rolePermissions: { select: { permission: { select: { resource: true, action: true } } } },
      },
    })
    return roles.map(({ rolePermissions, ...role }) => ({
      ...role,
      assignable:
        callerIsAdmin ||
        permissionsBeyond(
          rolePermissions.map((rp) => `${rp.permission.resource}:${rp.permission.action}`),
          callerPermissions
        ).length === 0,
    }))
  },

  async getById(id: string, organizationId: string) {
    return prisma.role.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: { rolePermissions: { include: { permission: true } } },
    })
  },

  async listAllPermissions() {
    const permissions = await prisma.permission.findMany({
      orderBy: [{ module: "asc" }, { resource: "asc" }, { action: "asc" }],
    })
    const rows = permissions.map((p) => {
      const resourceLabel = RESOURCE_LABELS[p.resource] || p.resource
      const placement = placementOf(p.resource, resourceLabel)
      return {
        ...p,
        name: PERMISSION_NAMES.get(`${p.resource}:${p.action}`) ?? p.name,
        resourceLabel,
        // Same tree as the sidebar (module → subgroup → page); `module` stays the stored grouping.
        moduleLabel: placement.module,
        subgroup: placement.subgroup,
        pageLabel: placement.page,
        pageHref: placement.href,
        order: placement.order,
      }
    })
    // Sidebar order; within a page, the catalog order (read, create, update, delete, extras).
    return rows.sort((a, b) => a.order - b.order || catalogRank(a) - catalogRank(b))
  },

  async create(input: CreateRoleInput, organizationId: string) {
    const existing = await prisma.role.findFirst({ where: { name: input.name, organizationId, deletedAt: null } })
    if (existing) {
      throw new Error("Já existe um papel com este nome")
    }
    return prisma.role.create({
      data: {
        organizationId,
        name: input.name,
        description: input.description,
        rolePermissions: { create: input.permissionIds.map((permissionId) => ({ permissionId })) },
      },
    })
  },

  async update(id: string, input: UpdateRoleInput, organizationId: string) {
    const role = await prisma.role.findFirst({ where: { id, organizationId, deletedAt: null } })
    if (!role) throw new Error("Papel não encontrado")
    // User profiles are linked to system roles by name (SYSTEM_ROLE_NAMES).
    if (role.isSystem && input.name && input.name !== role.name)
      throw new Error("Papéis do sistema não podem ser renomeados")

    if (input.name) {
      const existing = await prisma.role.findFirst({ where: { name: input.name, organizationId, deletedAt: null, id: { not: id } } })
      if (existing) throw new Error("Já existe um papel com este nome")
    }

    await prisma.rolePermission.deleteMany({ where: { roleId: id } })
    const updated = await prisma.role.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        rolePermissions: { create: input.permissionIds.map((permissionId) => ({ permissionId })) },
      },
    })
    // Bumps the access stamp of everyone holding the role, so open sessions reload their permissions.
    await prisma.user.updateMany({ where: { userRoles: { some: { roleId: id } } }, data: { updatedAt: new Date() } })
    return updated
  },

  async remove(id: string, organizationId: string) {
    const role = await prisma.role.findFirst({ where: { id, organizationId, deletedAt: null } })
    if (!role) throw new Error("Papel não encontrado")
    if (role.isSystem) throw new Error("Papéis do sistema não podem ser excluídos")

    const inUse = await prisma.userRole.count({ where: { roleId: id } })
    if (inUse > 0) throw new Error("Não é possível excluir um papel atribuído a usuários")

    // Soft delete: the permission links stay with the row; no user holds it (checked above).
    await prisma.role.update({ where: { id }, data: { deletedAt: new Date() } })
  },
}
