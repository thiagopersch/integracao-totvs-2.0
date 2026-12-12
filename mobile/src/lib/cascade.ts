/**
 * Cliente → Setores → Solicitantes cascade of the demand form, same rules as the web
 * (lib/demand-cascade.ts): a department applies to one or more clients and links its requesters;
 * a requester belongs to one or more clients.
 */

export type CascadeRequester = { id: string; clientIds: string[] }
export type CascadeDepartment = { id: string; clientIds: string[]; requesterIds: string[] }

/** Departments selectable for the client; `keepIds` (already saved on the demand) stay listed. */
export function departmentsForClient<T extends CascadeDepartment>(
  departments: T[],
  clientId: string,
  keepIds: string[] = []
): T[] {
  return departments.filter((d) => d.clientIds.includes(clientId) || keepIds.includes(d.id))
}

/** Requesters of the client linked to any of the selected departments; `keepIds` stay listed. */
export function requestersForDepartments<T extends CascadeRequester>(
  requesters: T[],
  departments: CascadeDepartment[],
  clientId: string,
  departmentIds: string[],
  keepIds: string[] = []
): T[] {
  const selected = new Set(departmentIds)
  const linked = new Set(departments.filter((d) => selected.has(d.id)).flatMap((d) => d.requesterIds))
  return requesters.filter((r) => (r.clientIds.includes(clientId) && linked.has(r.id)) || keepIds.includes(r.id))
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
