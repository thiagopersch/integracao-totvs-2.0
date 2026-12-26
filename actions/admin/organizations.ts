"use server"

import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { createOrganizationRoles } from "@/lib/organization-setup"
import { isPlatformAdmin } from "@/lib/platform-admin"
import { getRequestContext } from "@/lib/tenant"
import { nameSchema } from "@/lib/validators"
import { SYSTEM_ROLE_NAMES } from "@/config/permissions"
import { auditService } from "@/services/audit.service"

const DENIED = { success: false as const, error: "Somente o administrador geral" }

async function platformAdminId() {
  const { userId } = await getRequestContext()
  return (await isPlatformAdmin(userId)) ? userId : null
}

const createSchema = z.object({ name: nameSchema("Nome"), document: z.string().trim().max(20).optional() })

export async function createOrganization(input: { name: string; document?: string }) {
  const userId = await platformAdminId()
  if (!userId) return DENIED
  const parsed = createSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }
  const name = parsed.data.name.trim()
  const base =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "organizacao"
  const taken = new Set((await prisma.organization.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((o) => o.slug))
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`

  try {
    const organization = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({ data: { name, slug, document: parsed.data.document || null } })
      await createOrganizationRoles(tx, created.id)
      return created
    })
    await auditService.log({ action: "CREATE", entity: "Organization", entityId: organization.id, organizationId: organization.id, userId, newData: { name } })
    return { success: true as const, id: organization.id }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

const linkSchema = z.object({ organizationId: z.string().min(1), email: z.string().trim().email("E-mail inválido"), role: z.enum(["ADMIN", "MANAGER", "USER"]) })

/** Gives an existing account access to one more organization. Its password is neither read nor changed. */
export async function linkUserToOrganization(input: { organizationId: string; email: string; role: string }) {
  const userId = await platformAdminId()
  if (!userId) return DENIED
  const parsed = linkSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }
  const { organizationId, email, role } = parsed.data

  const accounts = await prisma.user.findMany({
    where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
    select: { id: true, email: true, memberships: { select: { organizationId: true } } },
  })
  const account = accounts.find((a) => a.email.toLowerCase() === email.toLowerCase())
  if (!account) return { success: false as const, error: "Não há conta com esse e-mail. Crie o usuário primeiro na organização dele." }
  if (account.memberships.some((m) => m.organizationId === organizationId)) {
    return { success: false as const, error: "Essa conta já está nesta organização" }
  }
  const systemRole = await prisma.role.findFirst({
    where: { organizationId, isSystem: true, name: SYSTEM_ROLE_NAMES[role], deletedAt: null },
    select: { id: true },
  })
  if (!systemRole) return { success: false as const, error: "A organização não tem os papéis do sistema" }

  await prisma.$transaction([
    prisma.userOrganization.create({ data: { userId: account.id, organizationId, role } }),
    prisma.userRole.create({ data: { userId: account.id, roleId: systemRole.id } }),
    prisma.user.update({ where: { id: account.id }, data: { updatedAt: new Date() } }),
  ])
  await auditService.log({ action: "CREATE", entity: "UserOrganization", entityId: account.id, organizationId, userId, newData: { email: account.email, role } })
  return { success: true as const }
}
