import type { DocOptions, DocumentacaoPS, PortalOverviewSpec, PortalProcessDocState, StyleConfig } from "@/lib/ps-docs/types"

/** Form inputs saved with a docs / logic-trails generation (never the session cookie). */
export type PsDocsHistoryParams = {
  docMode: "processo" | "portal"
  idPs: string
  idPortal: string
  localId: string
  crmDomain: string
}

/** Structured output of "Gerar documentação" and "Trilhas de lógica" — re-rendered by the same
 *  result components (and their exports) when reopened from the history. */
export type PsDocsHistoryResult =
  | { mode: "processo"; model: DocumentacaoPS; warnings: string[]; style: StyleConfig; options: DocOptions }
  | { mode: "portal"; overview: PortalOverviewSpec | null; processDocs: PortalProcessDocState[]; style: StyleConfig; options: DocOptions }
