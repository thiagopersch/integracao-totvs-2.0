import { requirePermission } from "@/lib/rbac"
import { assertClientAllowed } from "@/lib/client-access"
import { prisma } from "@/lib/prisma"

/**
 * Guard of every read and write behind the client dashboard: the dashboard grant, the grants that own
 * the data being asked for, and the client inside both the organization and the user's scope.
 */
export async function requireClientDashboard(clientId: string, ...grants: [resource: string, action: string][]) {
  const ctx = await requirePermission("clients", "read")
  await requirePermission("client_dashboard", "view")
  for (const [resource, action] of grants) await requirePermission(resource, action)
  assertClientAllowed(clientId, ctx.allowedClientIds)
  const client = await prisma.client.findFirst({
    where: { id: clientId, organizationId: ctx.organizationId, deletedAt: null },
    select: { id: true, name: true },
  })
  if (!client) throw new Error("Cliente não encontrado")
  return { ...ctx, client }
}
