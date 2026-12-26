import type { Prisma, UserRoleLevel } from "@/generated/prisma/client"

/** Accounts that are active in the organization (whether it is their home one or not). */
export function membersOf(organizationId: string, role?: UserRoleLevel | Prisma.EnumUserRoleLevelFilter): Prisma.UserWhereInput {
  return { deletedAt: null, status: true, memberships: { some: { organizationId, status: true, ...(role && { role }) } } }
}
