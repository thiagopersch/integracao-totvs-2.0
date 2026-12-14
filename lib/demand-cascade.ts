/**
 * Cliente → Setores → Solicitantes cascade of the demand form: a department applies to one or more clients
 * (DepartmentClient) and is linked to its requesters (DepartmentRequester); a requester belongs to one or
 * more clients (RequesterClient). With a client branch picked, both are narrowed to that branch (see
 * lib/branches.ts). Pure so the form, the server-side validation and the tests share the same rules.
 */
import { fitsBranch, type BranchLink } from "@/lib/branches";

export type CascadeRequester = { id: string; clientIds: string[]; branches?: BranchLink[] };
export type CascadeDepartment = { id: string; clientIds: string[]; requesterIds: string[]; branches?: BranchLink[] };

/** Departments selectable for the client; `keepIds` (already saved on the demand) stay listed even if legacy/unlinked. */
export function departmentsForClient<T extends CascadeDepartment>(
  departments: T[],
  clientId: string,
  keepIds: string[] = [],
  branchId?: string | null,
): T[] {
  return departments.filter((d) => (d.clientIds.includes(clientId) && fitsBranch(d.branches, clientId, branchId)) || keepIds.includes(d.id));
}

/** Requesters of the client linked to any of the selected departments (union); `keepIds` stay listed as above. */
export function requestersForDepartments<T extends CascadeRequester>(
  requesters: T[],
  departments: CascadeDepartment[],
  clientId: string,
  departmentIds: string[],
  keepIds: string[] = [],
  branchId?: string | null,
): T[] {
  const selected = new Set(departmentIds);
  const linked = new Set(departments.filter((d) => selected.has(d.id)).flatMap((d) => d.requesterIds));
  return requesters.filter(
    (r) => (r.clientIds.includes(clientId) && linked.has(r.id) && fitsBranch(r.branches, clientId, branchId)) || keepIds.includes(r.id),
  );
}

/** Drops selected ids that are no longer among the options. */
export function pruneSelection(selectedIds: string[], options: { id: string }[]): string[] {
  const allowed = new Set(options.map((o) => o.id));
  return selectedIds.filter((id) => allowed.has(id));
}

/** Nothing selected and exactly one option → that option is picked; otherwise the selection is kept as-is. */
export function autoPickSingle(selectedIds: string[], options: { id: string }[]): string[] {
  return selectedIds.length === 0 && options.length === 1 ? [options[0].id] : selectedIds;
}
