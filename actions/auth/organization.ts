"use server"

import { auth, unstable_update } from "@/auth"
import { prisma } from "@/lib/prisma"
import { auditService } from "@/services/audit.service"

/** Changes the organization of the session, only to one the account belongs to. */
export async function switchOrganization(organizationId: string) {
  const session = await auth()
  if (!session?.user || session.user.changePassword) return { success: false as const, error: "Sessão inválida" }
  const membership = await prisma.userOrganization.findFirst({
    where: { userId: session.user.id, organizationId: String(organizationId), status: true, organization: { status: true, deletedAt: null } },
    select: { organizationId: true },
  })
  if (!membership) return { success: false as const, error: "Você não tem acesso a essa organização" }

  await unstable_update({ user: { organizationId: membership.organizationId } })
  await auditService.log({
    action: "UPDATE",
    entity: "Session",
    entityId: session.user.id,
    organizationId: membership.organizationId,
    userId: session.user.id,
    newData: { activeOrganization: membership.organizationId },
  })
  return { success: true as const }
}
