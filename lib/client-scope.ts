import { prisma } from "@/lib/prisma";
import { assertClientAllowed } from "@/lib/client-access";
import type { RequestContext } from "@/lib/tenant";

/** Report schedules and sheet syncs run with no user in context, so their clients must fit the
 *  creator's scope: "every client" (empty list) is only allowed to users who can see every client
 *  of the organization. */
export async function assertClientListScope(clientIds: string[], ctx: RequestContext) {
  if (clientIds.length) {
    clientIds.forEach((id) => assertClientAllowed(id, ctx.allowedClientIds));
    return;
  }
  const total = await prisma.client.count({ where: { organizationId: ctx.organizationId, deletedAt: null } });
  const visible = await prisma.client.count({
    where: { organizationId: ctx.organizationId, deletedAt: null, id: { in: ctx.allowedClientIds } },
  });
  if (visible < total) throw new Error("Selecione os clientes (você não tem acesso a todos os clientes)");
}

/**
 * `where` fragments for stored rules (report schedules, sheet syncs): a non-admin only sees rules
 * whose clients are all released to them, even when an admin released the rule itself. A rule with
 * "every client" (empty list) needs access to every client, unless the user created it (its runs are
 * then cut to what they can see, see `restrictRuleClients`).
 */
export async function ruleClientScopeWhere(scope: { organizationId: string; userId: string; role: string }) {
  if (scope.role === "ADMIN") return [];
  const released = await prisma.userClient.findMany({ where: { userId: scope.userId }, select: { clientId: true } });
  const hidden = await prisma.client.findMany({
    where: { organizationId: scope.organizationId, id: { notIn: released.map((r) => r.clientId) } },
    select: { id: true },
  });
  if (!hidden.length) return [];
  return [
    { NOT: { clientIds: { hasSome: hidden.map((c) => c.id) } } },
    { OR: [{ clientIds: { isEmpty: false } }, { createdByUserId: scope.userId }] },
  ];
}

/**
 * The clients a stored rule may read when run by or for `userIds` (creator, who pressed "run"):
 * its list cut to what every non-admin among them has access to today. `null` = nothing to cut;
 * an empty array = nothing left, and the caller must not treat it as "every client".
 */
export async function restrictRuleClients(
  organizationId: string,
  clientIds: string[],
  userIds: (string | null | undefined)[]
): Promise<string[] | null> {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  if (!ids.length) return null;
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, memberships: { none: { organizationId, role: "ADMIN" } } },
    select: { allowedClients: { select: { clientId: true } } },
  });
  if (!users.length) return null;
  const base = clientIds.length
    ? clientIds
    : (await prisma.client.findMany({ where: { organizationId, deletedAt: null }, select: { id: true } })).map((c) => c.id);
  const sets = users.map((u) => new Set(u.allowedClients.map((c) => c.clientId)));
  const allowed = base.filter((id) => sets.every((set) => set.has(id)));
  return allowed.length === base.length ? null : allowed;
}
