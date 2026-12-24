import { runAiToolCall } from "@/lib/ai"
import { prisma } from "@/lib/prisma"
import { isReadOnlySql } from "@/lib/sql-readonly"
import { aiSettingsService } from "@/services/ai-settings.service"

const MAX_COLUMNS = 400

const SYSTEM = `Você escreve consultas SQL (SQL Server) para o banco do TOTVS RM.
Use apenas as tabelas, colunas e relacionamentos informados. Devolva somente um SELECT (pode usar WITH); nunca escreva comando que grave, altere ou apague.
Parâmetros do usuário viram :NOME. Se faltar tabela ou coluna para responder, diga o que falta em "notes".`

const TOOL = {
  name: "escrever_sql",
  description: "Devolve a consulta.",
  parameters: {
    type: "object",
    properties: {
      sql: { type: "string", description: "A consulta SELECT." },
      notes: { type: "string", description: "Suposições feitas ou o que falta, em poucas frases." },
    },
    required: ["sql", "notes"],
  },
}

export const sqlGenerateService = {
  /** Sends the question and the structure of the chosen tables only; no row of any client. Never runs the result. */
  async generate(organizationId: string, question: string, tables: string[]) {
    const config = await aiSettingsService.getClientConfig(organizationId)
    if (!config) throw new Error("O Assistente IA não está configurado ou está desativado — configure em Configurações > Assistente IA.")

    const [columns, links] = await Promise.all([
      prisma.totvsDictionaryColumn.findMany({ where: { table: { in: tables } }, orderBy: [{ table: "asc" }, { column: "asc" }], take: MAX_COLUMNS }),
      prisma.totvsTableLink.findMany({ where: { masterTable: { in: tables }, childTable: { in: tables } }, take: 100 }),
    ])
    if (columns.length === 0) throw new Error("As tabelas escolhidas não têm colunas no dicionário")

    const prompt = [
      `Pergunta: ${question}`,
      `Colunas:\n${columns.map((c) => `${c.table}.${c.column} - ${c.description}`).join("\n")}`,
      links.length ? `Relacionamentos:\n${links.map((l) => `${l.masterTable}(${l.masterField}) -> ${l.childTable}(${l.childField})`).join("\n")}` : "",
    ].join("\n\n")

    const result = await runAiToolCall(config, SYSTEM, [{ role: "user", content: prompt }], TOOL)
    const input = result.toolInput as { sql?: unknown; notes?: unknown } | null
    const sql = typeof input?.sql === "string" ? input.sql.trim() : ""
    if (!sql) throw new Error(typeof input?.notes === "string" && input.notes ? input.notes : "A IA não devolveu uma consulta — tente novamente.")
    if (!isReadOnlySql(sql)) throw new Error("A IA devolveu um comando que não é somente leitura; ele foi descartado.")
    return { sql, notes: typeof input?.notes === "string" ? input.notes : "", truncated: columns.length === MAX_COLUMNS }
  },
}
