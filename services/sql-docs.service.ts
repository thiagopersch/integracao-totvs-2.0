import { runAiToolCall } from "@/lib/ai";
import { extractSql } from "@/lib/sql-docs/extract-tables";
import { buildUserMessage, documentSqlQueryTool, toSqlDocEntry, type DictionaryTable } from "@/lib/sql-docs/prompt";
import type { SqlDocEntry } from "@/lib/sql-docs/types";
import { getDictionaryForTables } from "@/queries/sql-docs";
import type { AnalyzeSqlQueryInput } from "@/schemas/sql-docs.schema";
import { aiSettingsService } from "@/services/ai-settings.service";
import { dataSourceKnowledgeService } from "@/services/data-source-knowledge.service";
import { getInstructionSet } from "@/queries/ai-instructions";

/** Columns per table sent to the model — the ones the query mentions; tables with no match keep
 *  a few so the model still sees the vocabulary. */
function sliceDictionary(dictionary: DictionaryTable[], identifiers: Set<string>): DictionaryTable[] {
  return dictionary.map((d) => {
    const used = d.columns.filter((c) => identifiers.has(c.column));
    return { ...d, columns: used.length ? used : d.columns.slice(0, 15) };
  });
}

export const sqlDocsService = {
  async analyze(organizationId: string, input: AnalyzeSqlQueryInput, onDelta?: (chunk: string) => void): Promise<SqlDocEntry> {
    const config = await aiSettingsService.getClientConfig(organizationId);
    if (!config) throw new Error("O Assistente IA não está configurado ou está desativado — configure em Configurações > Assistente IA.");

    const extraction = extractSql(input.sql);
    const dictionary = sliceDictionary(await getDictionaryForTables(extraction.tables.map((t) => t.name)), extraction.identifiers);
    // Reference documentation (data sources) relevant to this query: tables, columns, title and the start of the SQL.
    const tables = extraction.tables.map((t) => t.name);
    const documentation = await dataSourceKnowledgeService.retrieve(
      organizationId,
      [input.title, ...tables, ...[...extraction.identifiers].slice(0, 80), input.sql.slice(0, 800)].join(" "),
      // The web search only gets the subject and table names, never the SQL text.
      { config, query: `Documentação TOTVS sobre "${input.title}". Tabelas: ${tables.join(", ")}` }
    );
    // The prompt text is the organization's (AI tab); the code only decides what goes in and in which order.
    const instructions = await getInstructionSet(organizationId);
    const system = [
      instructions.text("sql_docs.system"),
      documentation.block ? [instructions.text("general.documentation-guidance"), instructions.text("sql_docs.documentation-note")].filter(Boolean).join("\n") : "",
      instructions.custom("SQL_DOCS"),
    ]
      .filter(Boolean)
      .join("\n\n");

    const result = await runAiToolCall(config, system, [{ role: "user", content: buildUserMessage(input, extraction, dictionary, documentation.block) }], documentSqlQueryTool(instructions.text("tool.document_sql_query")), onDelta);
    if (!result.toolInput) throw new Error(result.text?.trim() ? `A IA não devolveu a documentação: ${result.text.trim().slice(0, 300)}` : "A IA não devolveu a documentação — tente novamente.");

    const entry = toSqlDocEntry(result.toolInput, input, extraction, dictionary);
    if (entry.rules.length === 0) throw new Error("A IA não identificou regras nesta consulta — tente novamente.");
    return documentation.sources.length ? { ...entry, referencedSources: documentation.sources } : entry;
  },
};
