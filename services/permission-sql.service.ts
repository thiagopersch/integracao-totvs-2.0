import { runAiToolCall } from "@/lib/ai"
import type { AiToolDefinition } from "@/lib/ai/types"
import {
  isSecretColumn,
  PERMISSION_EXPANSION_TABLES,
  PERMISSION_OUTPUT_COLUMNS,
  permissionSqlProblem,
  permissionTables,
} from "@/lib/tbc-permission/permission-sql"
import { getInstructionSet } from "@/queries/ai-instructions"
import { getDictionaryForTables } from "@/queries/sql-docs"
import { getTableLinksAmong, getTableLinksTouching } from "@/queries/totvs-table-links"
import { aiSettingsService } from "@/services/ai-settings.service"

const generateTool = (description: string): AiToolDefinition => ({
  name: "generate_permission_sql",
  description,
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["sql", "notes"],
    properties: {
      sql: { type: "string", description: `O SELECT, com as colunas ${PERMISSION_OUTPUT_COLUMNS.join(", ")}.` },
      notes: {
        type: "array",
        items: { type: "string" },
        description: "Observações curtas: o que foi assumido e o que conferir.",
      },
    },
  },
})

/** Tables of the permission domain according to the registered relationships. */
export async function getPermissionTables(): Promise<string[]> {
  return permissionTables(await getTableLinksTouching(PERMISSION_EXPANSION_TABLES))
}

export const permissionSqlService = {
  async generate(organizationId: string): Promise<{ sql: string; notes: string[] }> {
    const config = await aiSettingsService.getClientConfig(organizationId)
    if (!config)
      throw new Error(
        "O Assistente IA não está configurado ou está desativado — configure em Configurações > Assistente IA."
      )

    const tables = await getPermissionTables()
    const [dictionary, links] = await Promise.all([getDictionaryForTables(tables), getTableLinksAmong(tables)])
    if (!dictionary.length)
      throw new Error("O dicionário de dados não tem as tabelas de permissão — importe o dicionário TOTVS.")

    const schema = dictionary
      .map((t) => {
        const columns = t.columns
          .filter((c) => !isSecretColumn(c.column))
          .map((c) => `  ${c.column}: ${c.description ?? ""}`)
        return [`${t.table} — ${t.description ?? ""}`, ...columns].join("\n")
      })
      .join("\n\n")
    const relationships = links.length
      ? links.map((l) => `${l.masterTable}(${l.masterField}) -> ${l.childTable}(${l.childField})`).join("\n")
      : "(nenhum relacionamento cadastrado entre estas tabelas)"

    const instructions = await getInstructionSet(organizationId)
    const system = [
      instructions.text("permission_sql.system"),
      instructions.text("permission_sql.menus"),
      instructions.custom("PERMISSION_SQL"),
    ]
      .filter(Boolean)
      .join("\n\n")

    const result = await runAiToolCall(
      config,
      system,
      [{ role: "user", content: `DICIONÁRIO DE DADOS\n\n${schema}\n\nRELACIONAMENTOS DE TABELAS\n${relationships}` }],
      generateTool(instructions.text("tool.generate_permission_sql"))
    )
    const input = result.toolInput as { sql?: unknown; notes?: unknown } | null
    const sql = typeof input?.sql === "string" ? input.sql.trim() : ""
    if (!sql)
      throw new Error(
        result.text?.trim()
          ? `A IA não devolveu a SQL: ${result.text.trim().slice(0, 300)}`
          : "A IA não devolveu a SQL — tente novamente."
      )
    const problem = permissionSqlProblem(sql, tables)
    if (problem)
      throw new Error(`A SQL gerada foi recusada: ${problem}. Gere novamente ou ajuste as instruções na aba IA.`)
    const notes = Array.isArray(input?.notes) ? input.notes.filter((n): n is string => typeof n === "string") : []
    return { sql: sql.replace(/;\s*$/, ""), notes }
  },
}
