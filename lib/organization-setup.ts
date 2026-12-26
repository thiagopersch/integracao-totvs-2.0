import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, RESOURCE_LABELS, SYSTEM_ROLE_NAMES } from "../config/permissions"
import { presetPermissionKeys, ROLE_PRESETS } from "./permission-catalog"
import type { PrismaClient } from "../generated/prisma/client"

/** System and preset roles of an organization. Only creates what is missing, by name. */
export async function createOrganizationRoles(db: Pick<PrismaClient, "permission" | "role">, organizationId: string) {
  const permissions = await db.permission.findMany({ select: { id: true, resource: true, action: true } })
  const idByKey = new Map(permissions.map((p) => [`${p.resource}:${p.action}`, p.id]))
  const wanted = [
    ...(Object.keys(SYSTEM_ROLE_NAMES) as (keyof typeof SYSTEM_ROLE_NAMES)[]).map((key) => ({
      name: SYSTEM_ROLE_NAMES[key] as string,
      description: "Papel do sistema",
      isSystem: true,
      keys: DEFAULT_ROLE_PERMISSIONS[key],
    })),
    ...ROLE_PRESETS.map((preset) => ({
      name: preset.name,
      description: preset.description,
      isSystem: false,
      keys: presetPermissionKeys(preset, PERMISSIONS, RESOURCE_LABELS),
    })),
  ]
  const created: string[] = []
  for (const { keys, ...role } of wanted) {
    const exists = await db.role.findFirst({ where: { organizationId, name: role.name, deletedAt: null }, select: { id: true } })
    if (exists) continue
    const permissionIds = keys.map((key) => idByKey.get(key)).filter((id): id is string => !!id)
    if (!permissionIds.length) continue
    await db.role.create({
      data: { ...role, organizationId, rolePermissions: { create: permissionIds.map((permissionId) => ({ permissionId })) } },
    })
    created.push(role.name)
  }
  return created
}
