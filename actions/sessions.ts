"use server"

import { auth, signOut } from "@/auth"
import { prisma } from "@/lib/prisma"
import { auditService } from "@/services/audit.service"

/** Ends every session of the signed-in user, this one included (web and mobile). */
export async function signOutEverywhere() {
  const session = await auth()
  if (!session?.user) return { success: false as const, error: "Sessão inválida" }
  await prisma.user.update({ where: { id: session.user.id }, data: { sessionsRevokedAt: new Date() } })
  await auditService.log({ action: "UPDATE", entity: "User", entityId: session.user.id, newData: { sessions: "revoked" } })
  await signOut({ redirect: false })
  return { success: true as const }
}
