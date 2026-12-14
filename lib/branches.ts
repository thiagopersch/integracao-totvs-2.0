/**
 * Client branches (filiais), shared by forms, filters and server-side validation. Setores and solicitantes
 * may be tied to branches of each of their clients; without any branch marked for a client they are
 * available in all of that client's branches. Client-safe (no server imports).
 */

export type BranchOption = { id: string; clientId: string; name: string; color: string; status: boolean };

export type BranchLink = { branchId: string; clientId: string };

export function fitsBranch(links: BranchLink[] | undefined, clientId: string, branchId?: string | null): boolean {
  if (!branchId) return true;
  const own = (links ?? []).filter((l) => l.clientId === clientId);
  return own.length === 0 || own.some((l) => l.branchId === branchId);
}

/** Active branches of the client; `keepId` (the one already saved) stays listed even if deactivated. */
export function branchesOfClient<T extends BranchOption>(branches: T[], clientId: string, keepId?: string | null): T[] {
  return branches.filter((b) => b.clientId === clientId && (b.status || b.id === keepId));
}

/**
 * MultiSelect items for the branches of the given clients (every branch when `clientIds` is empty),
 * grouped by client. The label carries the client name when more than one client is listed, so the
 * selected chips stay unambiguous.
 */
export function branchItems(
  branches: BranchOption[],
  clients: { id: string; name: string }[],
  clientIds: string[] = [],
) {
  const wanted = new Set(clientIds);
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const listed = branches.filter((b) => (!wanted.size || wanted.has(b.clientId)) && names.has(b.clientId));
  const many = new Set(listed.map((b) => b.clientId)).size > 1;
  return listed
    .map((b) => ({
      value: b.id,
      label: many ? `${names.get(b.clientId)} — ${b.name}` : b.name,
      color: b.color,
      group: names.get(b.clientId),
    }))
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.label.localeCompare(b.label));
}

/** Drops picked branches that don't belong to any of the clients (no client picked keeps them all). */
export function pruneBranchIds(branchIds: string[], branches: BranchOption[], clientIds: string[]): string[] {
  if (!clientIds.length) return branchIds;
  const wanted = new Set(clientIds);
  const allowed = new Set(branches.filter((b) => wanted.has(b.clientId)).map((b) => b.id));
  return branchIds.filter((id) => allowed.has(id));
}

/** `where` fragment of demand queries: an empty selection means every branch (and demands without one). */
export const demandBranchWhere = (branchIds?: string[]) => (branchIds?.length ? { branchId: { in: branchIds } } : {});
