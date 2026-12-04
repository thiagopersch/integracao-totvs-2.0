import type { DocOptions, DocumentacaoPS, PortalOverviewSpec, PortalProcessDocState, StyleConfig } from "@/lib/ps-docs/types"

/** Form inputs saved with a docs / logic-trails generation (never the session cookie). */
export type PsDocsHistoryParams = {
  docMode: "processo" | "portal"
  idPortals: string[]
  /** `idPortal:idPs` per picked process; empty = all. */
  processos: string[]
  localId: string
  crmDomain: string
  /** Saved before the portal and process fields accepted several values. */
  idPortal?: string
  idPs?: string
}

/** Structured output of "Gerar documentação" and "Trilhas de lógica" — re-rendered by the same
 *  result components (and their exports) when reopened from the history. */
export type PsDocsHistoryResult =
  | { mode: "processo"; model: DocumentacaoPS; warnings: string[]; style: StyleConfig; options: DocOptions }
  | {
      mode: "portal"
      /** One per portal; empty when the run only documented picked processes. */
      overviews?: PortalOverviewSpec[]
      /** Saved before a run could cover several portals. */
      overview?: PortalOverviewSpec | null
      processDocs: PortalProcessDocState[]
      style: StyleConfig
      options: DocOptions
    }
