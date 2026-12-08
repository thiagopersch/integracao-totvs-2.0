// The monthly report of a client, as data: one model rendered to HTML, DOCX and Markdown.

export type ReportBlock =
  | { kind: "text"; text: string }
  | { kind: "list"; label?: string; items: string[] }
  | { kind: "table"; label?: string; head: string[]; rows: string[][] }
  | { kind: "code"; label: string; code: string; lang: "json" | "html" }

export type ReportSection = { id: ReportSectionId; title: string; blocks: ReportBlock[] }

export type ClientReport = { title: string; subtitle: string; sections: ReportSection[] }

export const REPORT_SECTIONS = ["summary", "errors", "integrations", "demands", "contracts", "finance"] as const
export type ReportSectionId = (typeof REPORT_SECTIONS)[number]

export const REPORT_SECTION_LABELS: Record<ReportSectionId, string> = {
  summary: "Resumo do mês",
  errors: "Erros da Rubeus",
  integrations: "Integrações e backups",
  demands: "Demandas",
  contracts: "Contrato",
  finance: "Financeiro",
}
