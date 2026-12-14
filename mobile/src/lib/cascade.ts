/**
 * Cliente → Setores → Solicitantes cascade of the demand form, same rules as the web
 * (lib/demand-cascade.ts): a department applies to one or more clients and links its requesters;
 * a requester belongs to one or more clients. With a filial picked, both are narrowed to it
 * (lib/branches.ts on the server): no filial marked for that client = available in all of them.
 */

export type BranchLink = { branchId: string; clientId: string }

export function fitsBranch(links: BranchLink[] | undefined, clientId: string, branchId?: string | null): boolean {
  if (!branchId) return true
  const own = (links ?? []).filter((l) => l.clientId === clientId)
  return own.length === 0 || own.some((l) => l.branchId === branchId)
}

/** Active filiais of the client; `keepId` (already saved) stays listed even if deactivated. */
export function branchesOfClient<T extends { id: string; clientId: string; active: boolean }>(
  branches: T[],
  clientId: string,
  keepId?: string
): T[] {
  return branches.filter((b) => b.clientId === clientId && (b.active || b.id === keepId))
}

export type CascadeRequester = { id: string; clientIds: string[]; branches?: BranchLink[] }
export type CascadeDepartment = { id: string; clientIds: string[]; requesterIds: string[]; branches?: BranchLink[] }

/** Departments selectable for the client; `keepIds` (already saved on the demand) stay listed. */
export function departmentsForClient<T extends CascadeDepartment>(
  departments: T[],
  clientId: string,
  keepIds: string[] = [],
  branchId?: string
): T[] {
  return departments.filter(
    (d) => (d.clientIds.includes(clientId) && fitsBranch(d.branches, clientId, branchId)) || keepIds.includes(d.id)
  )
}

/** Requesters of the client linked to any of the selected departments; `keepIds` stay listed. */
export function requestersForDepartments<T extends CascadeRequester>(
  requesters: T[],
  departments: CascadeDepartment[],
  clientId: string,
  departmentIds: string[],
  keepIds: string[] = [],
  branchId?: string
): T[] {
  const selected = new Set(departmentIds)
  const linked = new Set(departments.filter((d) => selected.has(d.id)).flatMap((d) => d.requesterIds))
  return requesters.filter(
    (r) =>
      (r.clientIds.includes(clientId) && linked.has(r.id) && fitsBranch(r.branches, clientId, branchId)) ||
      keepIds.includes(r.id)
  )
}

/** Drops selected ids that are no longer among the options. */
export function pruneSelection(selectedIds: string[], options: { id: string }[]): string[] {
  const allowed = new Set(options.map((o) => o.id))
  return selectedIds.filter((id) => allowed.has(id))
}

/** Nothing selected and exactly one option → that option is picked. */
export function autoPickSingle(selectedIds: string[], options: { id: string }[]): string[] {
  return selectedIds.length === 0 && options.length === 1 ? [options[0].id] : selectedIds
}
