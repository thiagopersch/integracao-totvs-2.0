import "server-only"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getRequestContext } from "@/lib/tenant"
import { isPlatformAdminEmail } from "@/lib/platform-admin-email"

/**
 * The app's general administrator: above every organization. It is not a permission or a role (an
 * organization's admin could hand those out to themselves): only the account of PLATFORM_ADMIN_EMAIL,
 * with a flag no screen writes (migration, scripts/sync-permissions.ts). Always read from the
 * database, so deactivating it takes effect on the next request.
 */
export async function isPlatformAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, isPlatformAdmin: true, status: true, deletedAt: true } })
  return Boolean(user?.isPlatformAdmin && isPlatformAdminEmail(user.email) && user.status && !user.deletedAt)
}

/** For pages: anyone else gets "not found". */
export async function requirePlatformAdmin() {
  const ctx = await getRequestContext()
  if (!(await isPlatformAdmin(ctx.userId))) notFound()
  return ctx
}
