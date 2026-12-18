import { normName } from "./group-events"
import type { CrmOpportunity, CrmProcess } from "./types"

export interface ProcessGroup {
  id: string
  nome: string
  opportunities: CrmOpportunity[]
}

/**
 * Opportunities grouped by process, in the order the CRM lists its processes.
 * - With `permitted` (the processes the connected Rubeus account can see): opportunities of other
 *   processes are left out, and so are processes the contact has nothing in.
 * - Without it (public API, no way to know the permission): grouped by the process they carry.
 */
export function groupByProcess(opportunities: CrmOpportunity[], permitted?: CrmProcess[]): ProcessGroup[] {
  const key = (o: CrmOpportunity) => o.processoId ?? `nome:${o.processo ?? ""}`
  if (permitted) {
    return permitted
      .map((p) => ({ id: p.id, nome: p.nome, opportunities: opportunities.filter((o) => o.processoId === p.id || (!o.processoId?.match(/^\d+$/) && normName(o.processo ?? o.processoId) === normName(p.nome))) }))
      .filter((g) => g.opportunities.length > 0)
  }
  const groups = new Map<string, ProcessGroup>()
  for (const o of opportunities) {
    const k = key(o)
    const group = groups.get(k) ?? { id: k, nome: o.processo ?? "Sem processo", opportunities: [] }
    group.opportunities.push(o)
    groups.set(k, group)
  }
  return [...groups.values()]
}

export const countOpportunities = (groups: ProcessGroup[]) => groups.reduce((sum, g) => sum + g.opportunities.length, 0)
