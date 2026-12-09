import type { AiToolDefinition } from "@/lib/ai/types";
import type { SqlExtraction } from "./extract-tables";
import type { SqlDocEntry, SqlDocField, SqlDocTable } from "./types";

/** Dictionary slice sent with one query: the tables it reads and the columns it mentions. */
export interface DictionaryTable {
  table: string;
  description: string | null;
  columns: { column: string; description: string }[];
}

const nullableString = { type: ["string", "null"] };

/** The tool the model answers with; `description` is the editable block `tool.document_sql_query`. */
export const documentSqlQueryTool = (description: string): AiToolDefinition => ({
  name: "document_sql_query",
  description,
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["title", "summary", "rules", "tables", "fields", "parameters"],
    properties: {
      title: { type: "string", description: "Título curto da consulta, ex.: 'Cadastra/Atualiza modalidades'." },
      summary: { type: "string", description: "Uma frase resumindo o objetivo da consulta." },
      rules: { type: "array", items: { type: "string" }, description: "Regras de funcionamento, uma frase por item." },
      tables: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "alias", "description", "role"],
          properties: {
            name: { type: "string", description: "Nome físico da tabela." },
            alias: nullableString,
            description: { ...nullableString, description: "Descrição da tabela (do dicionário quando houver)." },
            role: { type: "string", description: "Papel na consulta: principal, junção, junção opcional, subconsulta, existência…" },
          },
        },
      },
      fields: {
        type: "array",
        description: "Campos relevantes (retornados, filtros e junções).",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["table", "column", "description", "usage"],
          properties: {
            table: { type: "string" },
            column: { type: "string" },
            description: nullableString,
            usage: { type: "string", description: "Retorno, filtro, junção, ordenação ou agrupamento." },
          },
        },
      },
      parameters: {
        type: "array",
        description: "Parâmetros recebidos e o que representam, ex.: ':CODCOLIGADA — código da coligada'.",
        items: { type: "string" },
      },
    },
  },
});

export function buildUserMessage(
  input: { code: string; title: string; sql: string },
  extraction: SqlExtraction,
  dictionary: DictionaryTable[],
  /** `<documentacao_referencia>` block from the data sources ("" when none matched). */
  documentation = ""
): string {
  const known = new Set(dictionary.map((d) => d.table));
  const dictText = dictionary.length
    ? dictionary
        .map((d) => {
          const cols = d.columns.map((c) => `  - ${c.column}: ${c.description}`).join("\n");
          return `${d.table}: ${d.description ?? "(sem descrição)"}${cols ? `\n${cols}` : ""}`;
        })
        .join("\n")
    : "(nenhuma tabela encontrada no dicionário)";
  const missing = extraction.tables.map((t) => t.name).filter((t) => !known.has(t));

  return [
    input.code ? `Código da consulta: ${input.code}` : "",
    input.title ? `Título informado pelo usuário (mantenha): ${input.title}` : "Título: sugira um no padrão da integração.",
    extraction.parameters.length ? `Parâmetros detectados: ${extraction.parameters.join(", ")}` : "",
    `Dicionário TOTVS das tabelas usadas (tabela: descrição; colunas citadas: descrição):\n${dictText}`,
    missing.length ? `Tabelas sem descrição no dicionário (deduza pelo nome/uso): ${missing.join(", ")}` : "",
    documentation,
    `Consulta SQL:\n\`\`\`sql\n${input.sql}\n\`\`\``,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strOrNull = (v: unknown) => str(v) || null;

/** Turns the tool input into an entry, filling gaps from the dictionary and the user's input. */
export function toSqlDocEntry(
  raw: unknown,
  input: { id: string; code: string; title: string; sql: string },
  extraction: SqlExtraction,
  dictionary: DictionaryTable[]
): SqlDocEntry {
  const r = (raw ?? {}) as Record<string, unknown>;
  const dictByTable = new Map(dictionary.map((d) => [d.table, d]));
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);

  const tables: SqlDocTable[] = arr(r.tables)
    .map((t) => t as Record<string, unknown>)
    .map((t) => {
      const name = str(t.name).toUpperCase();
      return { name, alias: strOrNull(t.alias), description: strOrNull(t.description) ?? dictByTable.get(name)?.description ?? null, role: str(t.role) || "—" };
    })
    .filter((t) => t.name);
  // Tables the extractor saw but the model left out.
  for (const t of extraction.tables) {
    if (!tables.some((x) => x.name === t.name)) tables.push({ name: t.name, alias: t.aliases[0] ?? null, description: dictByTable.get(t.name)?.description ?? null, role: "—" });
  }

  const fields: SqlDocField[] = arr(r.fields)
    .map((f) => f as Record<string, unknown>)
    .map((f) => {
      const table = str(f.table).toUpperCase();
      const column = str(f.column).toUpperCase();
      const fromDict = dictByTable.get(table)?.columns.find((c) => c.column === column)?.description;
      return { table, column, description: fromDict ?? strOrNull(f.description), usage: str(f.usage) || "—" };
    })
    .filter((f) => f.column);

  const parameters = arr(r.parameters).map(str).filter(Boolean);
  for (const p of extraction.parameters) if (!parameters.some((x) => x.toUpperCase().startsWith(p))) parameters.push(p);

  return {
    id: input.id,
    code: input.code.trim(),
    title: input.title.trim() || str(r.title),
    summary: str(r.summary),
    rules: arr(r.rules).map(str).filter(Boolean),
    tables,
    fields,
    parameters,
    sql: input.sql,
  };
}
