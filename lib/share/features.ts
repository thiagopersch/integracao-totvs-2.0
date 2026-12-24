import { z } from "zod";

/** Modules a share link can expose, all limited to the link's client. Read-only except REQUESTS
 *  (the client opens requests and comments) and CLOSING (the client answers the month's hours). */
export const SHARE_FEATURES = ["LOGS", "DEMANDS", "CHECKLIST", "DOCS", "REQUESTS", "CLOSING"] as const;
export type ShareFeature = (typeof SHARE_FEATURES)[number];

export const SHARE_FEATURE_LABELS: Record<ShareFeature, string> = {
  LOGS: "Análise de logs",
  DEMANDS: "Demandas",
  CHECKLIST: "Checklist",
  DOCS: "Documentação",
  REQUESTS: "Solicitações",
  CLOSING: "Fechamento de horas",
};

export function isShareFeature(value: unknown): value is ShareFeature {
  return typeof value === "string" && (SHARE_FEATURES as readonly string[]).includes(value);
}

/** Saved Rubeus generations the DOCS module can list (the tools that produce documentation). */
export const SHARE_DOC_TOOLS = ["DOCS", "SQL_DOCS", "LOGIC_DOCS", "COMPARE", "FIELD_SEARCH", "FORM_TESTS"] as const;
export type ShareDocTool = (typeof SHARE_DOC_TOOLS)[number];

export function isShareDocTool(value: unknown): value is ShareDocTool {
  return typeof value === "string" && (SHARE_DOC_TOOLS as readonly string[]).includes(value);
}

export const SHARE_DOC_TOOL_LABELS: Record<ShareDocTool, string> = {
  DOCS: "Documentação de processo",
  SQL_DOCS: "Documentação SQL",
  LOGIC_DOCS: "Documentação de lógica",
  COMPARE: "Comparação",
  FIELD_SEARCH: "Busca de campos",
  FORM_TESTS: "Testes de formulário",
};

const idList = z.array(z.string().uuid()).max(50).default([]);

/** What a link exposes beyond the on/off of each module (stored in `ClientShareLink.config`). */
export const shareConfigSchema = z.object({
  /** TBCs of the client the CHECKLIST module may read. Empty = none. */
  tbcIds: idList,
  /** Saved checklists (TbcChecklist) the visitor can open. Empty = every checklist of the allowed TBCs. */
  checklistIds: idList,
  /** Saved Rubeus tools the DOCS module lists. Empty = every tool in SHARE_DOC_TOOLS. */
  docTools: z.array(z.enum(SHARE_DOC_TOOLS)).max(SHARE_DOC_TOOLS.length).default([]),
  /** Filiais the DEMANDS module is limited to. Empty = every demand of the client; absent keeps the saved ones. */
  branchIds: z.array(z.string().uuid()).max(50).optional(),
});
export type ShareLinkConfig = z.output<typeof shareConfigSchema>;

/** Stored JSON → config, falling back to "nothing extra allowed" when the row is malformed. */
export function parseShareConfig(raw: unknown): ShareLinkConfig {
  const parsed = shareConfigSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { tbcIds: [], checklistIds: [], docTools: [] };
}

/** Tools the DOCS module lists for a given config (empty config = all). */
export function allowedDocTools(config: ShareLinkConfig): ShareDocTool[] {
  return config.docTools.length ? config.docTools : [...SHARE_DOC_TOOLS];
}
