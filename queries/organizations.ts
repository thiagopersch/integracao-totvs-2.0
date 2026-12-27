// Not a "use server" module: takes the user id as a trusted argument.
import { prisma } from "@/lib/prisma"
import { organizationBrand } from "@/lib/org-brand"

export type OrganizationOption = { id: string; name: string }

/** Organizations the account can open, and the identity of the one in use. */
export async function organizationsOfSession(userId: string, activeOrganizationId: string) {
  const rows = await prisma.userOrganization.findMany({
    where: { userId, status: true, organization: { status: true, deletedAt: null } },
    select: { organization: { select: { id: true, name: true, configs: true } } },
    orderBy: { organization: { name: "asc" } },
  })
  return {
    options: rows.map((r) => ({ id: r.organization.id, name: r.organization.name })),
    brand: organizationBrand(rows.find((r) => r.organization.id === activeOrganizationId)?.organization.configs),
  }
}
