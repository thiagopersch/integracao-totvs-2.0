import type { LinkFilter } from "@/lib/tbc-checklist-filtro";
import { pickKnownPkValues } from "@/lib/tbc-checklist-filtro";
import { contextValues } from "@/lib/tbc-checklist-links";
import { rowValue } from "@/lib/tbc-checklist-records";
import type { ChecklistTableMeta } from "@/lib/tbc-checklist-types";

/**
 * Pure rules of what a share-link visitor may read from a TOTVS Data Server. The route handler
 * resolves the checklist from the database, then every row and table goes through these before it
 * leaves the server — a visitor sees the fields the checklist validates, never a whole record.
 */

export type ChecklistEntryLike = {
  dataserverCode: string;
  fields: { table: string; name: string }[];
  links: { parentCode: string; fields: { parent: string; child: string }[] }[];
};

type TableLike = { name: string; fields: { name: string; isPrimaryKey: boolean }[] };

/** table (lowercase) → columns (lowercase) the visitor may receive. */
export type VisibleColumns = Map<string, Set<string>>;

/**
 * Columns of one Data Server a visitor may receive: what the checklist picked, every primary key
 * (they only identify rows) and the main-table columns other Data Servers are linked by (their
 * values filter the children, so they must travel).
 */
export function visibleColumns(entries: ChecklistEntryLike[], code: string, tables: TableLike[]): VisibleColumns {
  const visible: VisibleColumns = new Map();
  const add = (table: string, column: string) => {
    const key = table.toLowerCase();
    if (!visible.has(key)) visible.set(key, new Set());
    visible.get(key)!.add(column.toLowerCase());
  };
  const entry = entries.find((e) => e.dataserverCode === code);
  for (const field of entry?.fields ?? []) add(field.table, field.name);
  for (const table of tables) for (const field of table.fields) if (field.isPrimaryKey) add(table.name, field.name);
  const mainTable = tables[0]?.name;
  if (mainTable) {
    for (const other of entries) {
      for (const link of other.links) {
        if (link.parentCode !== code) continue;
        for (const pair of link.fields) add(mainTable, pair.parent);
      }
    }
  }
  return visible;
}

/** Drops every column of a raw TOTVS row the visitor may not receive. */
export function filterRow(row: Record<string, string>, columns: Set<string> | undefined): Record<string, string> {
  if (!columns) return {};
  return Object.fromEntries(Object.entries(row).filter(([name]) => columns.has(name.toLowerCase())));
}

/** The related tables a visitor asked for, narrowed to what they may read — the main table and
 *  tables without a visible column are dropped, so the reader never even requests them. */
export function relatedTablesFor(visible: VisibleColumns, schema: ChecklistTableMeta[], requested: string[]): ChecklistTableMeta[] {
  const mainTable = schema[0]?.name.toLowerCase();
  const wanted = new Set(requested.map((name) => name.toLowerCase()));
  return schema.flatMap((table) => {
    const key = table.name.toLowerCase();
    if (key === mainTable || !wanted.has(key)) return [];
    const columns = visible.get(key);
    const fields = table.fields.filter((f) => columns?.has(f.name.toLowerCase()));
    return fields.length ? [{ name: table.name, fields }] : [];
  });
}

/**
 * Values (CODCOLIGADA/IDPS…) every row of the processo must carry, limited to columns the main table
 * has — the same ones the filtro of the main view applied.
 */
export function processoScopeValues(
  entry: ChecklistEntryLike,
  pkValues: Record<string, string>,
  mainFieldNames: string[]
): Record<string, string> {
  const known = pickKnownPkValues(mainFieldNames, contextValues(pkValues, entry.links as Parameters<typeof contextValues>[1]));
  return Object.fromEntries(Object.entries(known).filter(([, value]) => value.trim() !== ""));
}

/** A row belongs to the processo unless it has one of the scope columns with another value. */
export function rowInScope(row: Record<string, string>, scope: Record<string, string>): boolean {
  return Object.entries(scope).every(([field, expected]) => {
    const actual = rowValue(row, field);
    return actual === undefined || actual.trim() === expected.trim();
  });
}

/**
 * The visitor's `links` must be exactly the ones the checklist configured for the Data Server (same
 * count, same child columns, same order) — only the VALUES are theirs to send, never which columns
 * to filter by.
 */
export function linksMatchConfig(entry: ChecklistEntryLike, links: LinkFilter[] | undefined): boolean {
  const sent = links ?? [];
  if (sent.length !== entry.links.length) return false;
  return sent.every((link, index) => {
    const configured = entry.links[index].fields.map((f) => f.child.toLowerCase());
    return link.fields.length === configured.length && link.fields.every((name, i) => name.toLowerCase() === configured[i]);
  });
}

/** Primary keys travel in the URL of a SOAP call: plain values joined by ";" only. */
export const PRIMARY_KEY_PATTERN = /^[\w .,;:/-]{1,200}$/;
