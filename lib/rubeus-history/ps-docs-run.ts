import type { PortalOverviewSpec } from "@/lib/ps-docs/types"
import type { PsDocsHistoryResult } from "./types"

/** Portal overviews of a saved multi/portal run, whichever format it was saved in. */
export function overviewsOf(result: Extract<PsDocsHistoryResult, { mode: "portal" }>): PortalOverviewSpec[] {
  return result.overviews ?? (result.overview ? [result.overview] : [])
}

/** History title of a run over portals; `processCount` is given by runs that list processes. */
export function runTitle(idPortals: string[], overviews: PortalOverviewSpec[], processCount?: number): string {
  const nome = overviews[0]?.geral.nome
  const portals = idPortals.length === 1 ? `Portal ${idPortals[0]}${nome ? ` — ${nome}` : ""}` : `${idPortals.length} portais`
  return processCount !== undefined && overviews.length === 0 ? `${processCount} processos · ${portals}` : portals
}
