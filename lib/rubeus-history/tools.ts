import type { RubeusTool } from "@/generated/prisma/client"

export type { RubeusTool }

export interface RubeusToolMeta {
  tool: RubeusTool
  label: string
  /** Route of the tool — history entries reopen there with `?history=<id>`. */
  href: string
  /** Permission resource checked (with "execute") to save/reopen entries of this tool. */
  resource: string
}

/** Rubeus tools that keep a per-client generation history, in the order of the history tabs. */
export const RUBEUS_TOOLS: RubeusToolMeta[] = [
  { tool: "DOCS", label: "Documentações geradas", href: "/rubeus/docs", resource: "ps_docs" },
  { tool: "SQL_DOCS", label: "Documentações de consultas", href: "/rubeus/sql-docs", resource: "sql_docs" },
  { tool: "LOGIC_DOCS", label: "Trilhas de lógica", href: "/rubeus/logic-docs", resource: "ps_logic_docs" },
  { tool: "COMPARE", label: "Comparador de processo", href: "/rubeus/compare", resource: "ps_compare" },
  { tool: "FIELD_SEARCH", label: "Buscador de elementos", href: "/rubeus/field-search", resource: "ps_field_search" },
  { tool: "LOG_ANALYSIS", label: "Análise de logs", href: "/rubeus/log-analysis", resource: "ps_log_analysis" },
  { tool: "FORM_TESTS", label: "Testes automatizados", href: "/rubeus/form-tests", resource: "ps_ficha_test" },
]

export const RUBEUS_TOOL_META = Object.fromEntries(RUBEUS_TOOLS.map((t) => [t.tool, t])) as Record<RubeusTool, RubeusToolMeta>

export const RUBEUS_TOOL_VALUES = RUBEUS_TOOLS.map((t) => t.tool) as [RubeusTool, ...RubeusTool[]]
