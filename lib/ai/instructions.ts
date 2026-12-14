import { getInstructionBlock, type AiInstructionBlock, type AiInstructionUsageId } from "./instruction-registry"

/**
 * Pure logic over the editable instruction blocks (no database): merges the organization's rows with
 * the defaults of the registry, renders placeholders and validates what an administrator types.
 */

/** A row of `ai_instructions` — the fields the prompts need. */
export interface InstructionRow {
  key: string | null
  title: string
  content: string
  usage: AiInstructionUsageId
  position: number
  status: boolean
}

export type InstructionVars = Record<string, string | number>

const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g

export function findPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))]
}

/** Replaces the known `{{name}}` placeholders; the ones with no value are left as typed. */
export function renderPlaceholders(text: string, vars: InstructionVars = {}): string {
  return text.replace(PLACEHOLDER, (whole, name: string) => (name in vars ? String(vars[name]) : whole))
}

/** Blocks the screen can switch off. A tool or entity block with no text would break the feature. */
export const canDeactivate = (block: AiInstructionBlock) => block.kind === "behavior" || block.kind === "guardrail"

/** Which usages feed which feature: general instructions go to every feature
 *  but the web search (that call only carries a technical subject, no organization text) and the
 *  image transcription (it only describes what is in the picture). */
function appliesTo(rowUsage: AiInstructionUsageId, feature: AiInstructionUsageId) {
  return rowUsage === feature || (rowUsage === "GENERAL" && feature !== "WEB_SEARCH" && feature !== "DOCUMENT_IMAGES")
}

export interface InstructionSet {
  /** Text of a system block: the organization's row, else the default, "" when it was switched off. */
  text(key: string, vars?: InstructionVars): string
  /** The organization's own active instructions for a feature, in order, as one block of text ("" when none). */
  custom(feature: AiInstructionUsageId): string
}

export function buildInstructionSet(rows: InstructionRow[]): InstructionSet {
  const overrides = new Map(rows.filter((r) => r.key).map((r) => [r.key as string, r]))
  const customs = rows
    .filter((r) => !r.key && r.status)
    .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, "pt-BR"))

  return {
    text(key, vars) {
      const block = getInstructionBlock(key)
      if (!block) return ""
      const row = overrides.get(key)
      if (!row) return renderPlaceholders(block.content, vars)
      if (!row.status && canDeactivate(block)) return ""
      return renderPlaceholders(row.content, vars)
    },
    custom(feature) {
      return customs
        .filter((r) => appliesTo(r.usage, feature))
        .map((r) => `${r.title}:\n${r.content.trim()}`)
        .join("\n\n")
    },
  }
}

/** What is wrong with the text typed for a block, or null. `key` null = a custom instruction (no placeholders). */
export function validateInstructionText(key: string | null, text: string): string | null {
  const block = key ? getInstructionBlock(key) : undefined
  if (key && !block) return "Bloco desconhecido"
  const allowed = block?.placeholders ?? []
  const used = findPlaceholders(text)
  const unknown = used.find((p) => !allowed.includes(p))
  if (unknown) {
    return allowed.length
      ? `Variável {{${unknown}}} não existe neste bloco (disponíveis: ${allowed.map((p) => `{{${p}}}`).join(", ")})`
      : `Variável {{${unknown}}} não existe — este texto não aceita variáveis`
  }
  const missing = block?.required?.find((p) => !used.includes(p))
  if (missing) return `O texto precisa manter {{${missing}}}: o sistema depende dela`
  return null
}

/** The fixed parts of a feature's prompt as the model receives them, with markers where the code adds live data. */
export function previewPrompt(set: InstructionSet, feature: AiInstructionUsageId): string {
  const join = (parts: string[], sep = "\n\n") => parts.filter(Boolean).join(sep)
  const guidance = set.text("general.documentation-guidance")
  const custom = set.custom(feature)
  if (feature === "SQL_DOCS") {
    return join([
      set.text("sql_docs.system"),
      join([guidance, set.text("sql_docs.documentation-note")], "\n"),
      custom,
      "[A consulta, o dicionário TOTVS e a documentação encontrada vão na mensagem do usuário]",
    ])
  }
  if (feature === "PERMISSION_SQL") {
    return join([
      set.text("permission_sql.system"),
      set.text("permission_sql.menus"),
      custom,
      "[O dicionário de dados e os relacionamentos das tabelas de permissão vão na mensagem do usuário]",
    ])
  }
  if (feature === "WEB_SEARCH") return join([set.text("web_search.system", { notFound: "NADA_ENCONTRADO" }), custom])
  if (feature === "DOCUMENT_IMAGES") return join([set.text("data_sources.image_description"), custom, "[A imagem vai na mensagem do usuário]"])
  return join([
    join([set.text("assistant.persona"), set.text("assistant.questions"), set.text("assistant.records")]),
    join(
      [
        set.text("assistant.analyst-default", { defaultAnalyst: "[analista padrão do usuário]" }),
        set.text("assistant.record-limit", { maxRecords: 40 }),
      ],
      "\n"
    ),
    custom,
    "[ENTIDADES que o usuário pode criar, com os campos e as regras de cada uma]\n[LISTAS de clientes, analistas, projetos... a que o usuário tem acesso]\n[ÚLTIMOS LANÇAMENTOS POR CLIENTE]",
    guidance,
    "[HOJE: data atual]",
  ])
}
