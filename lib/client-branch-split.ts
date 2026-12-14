/**
 * Splits a client's demand figures by branch (filial), for the Dashboard tooltips. Client-safe.
 * Only demands carry a branch: contract, revenue, TBC or log figures are never split.
 */
import type { BranchOption } from "@/lib/branches"

export type BranchUsage = { branchId: string | null; minutes: number; count: number }

/** Demand figures of several clients, by client id. */
export type ClientBranchUsage = Record<string, BranchUsage[]>

export type BranchSlice = { id: string; name: string; color: string; minutes: number; count: number }

export const NO_BRANCH_NAME = "Sem filial"
export const NO_BRANCH_COLOR = "#6b7280"

/** Adds one demand (or an aggregated row) to `byClient`, merging by client and branch. */
export function addBranchUsage(
  byClient: ClientBranchUsage,
  clientId: string,
  branchId: string | null,
  minutes: number,
  count = 1
) {
  const list = (byClient[clientId] ??= [])
  const found = list.find((u) => u.branchId === branchId)
  if (found) {
    found.minutes += minutes
    found.count += count
  } else {
    list.push({ branchId, minutes, count })
  }
}

/**
 * The client's branches with their share of `usage`, biggest first: active ones always (0 included),
 * inactive ones only when they have figures, plus "Sem filial" for demands without a branch. Without
 * `usage` the widget's data has no branch, so only the active branches are listed. Empty when the
 * client has no branch.
 */
export function branchSlices(clientId: string, branches: BranchOption[], usage?: BranchUsage[]): BranchSlice[] {
  const own = branches.filter((b) => b.clientId === clientId)
  if (own.length === 0) return []
  const byId = new Map((usage ?? []).map((u) => [u.branchId, u]))
  const slices = own
    .filter((b) => b.status || byId.has(b.id))
    .map((b) => ({
      id: b.id,
      name: b.name,
      color: b.color,
      minutes: byId.get(b.id)?.minutes ?? 0,
      count: byId.get(b.id)?.count ?? 0,
    }))
    .sort((a, b) => b.minutes - a.minutes || b.count - a.count || a.name.localeCompare(b.name, "pt-BR"))
  const none = byId.get(null)
  if (none)
    slices.push({ id: "none", name: NO_BRANCH_NAME, color: NO_BRANCH_COLOR, minutes: none.minutes, count: none.count })
  return slices
}
