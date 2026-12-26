// Not a "use server" module: takes the organization id as a trusted argument.
import { prisma } from "@/lib/prisma"
import { DEFAULT_BRANDING, type Branding } from "@/lib/branding"
import { organizationBrand } from "@/lib/org-brand"
import { getBranding } from "@/queries/branding"

/** The first organization's identity is also the login screen's (nobody has signed in yet there). */
export async function organizationIdentity(organizationId: string): Promise<{ branding: Branding; isPrimary: boolean }> {
  const [organization, first] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, configs: true } }),
    prisma.organization.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } }),
  ])
  const isPrimary = first?.id === organizationId
  const branding =
    organizationBrand(organization.configs) ??
    (isPrimary ? await getBranding() : { ...DEFAULT_BRANDING, name: organization.name })
  return { branding, isPrimary }
}
