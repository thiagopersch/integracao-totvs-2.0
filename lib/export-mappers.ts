import type { Prisma } from "@/generated/prisma/client";
import type { demandIncludeRelations } from "@/services/demand.service";
import { formatDateOnly } from "@/utils/format";
import { demandAnalysts, demandDepartments, demandRequesters, joinNames } from "@/lib/demand-people";

export type DemandForExport = Prisma.DemandGetPayload<{ include: typeof demandIncludeRelations }>;

export interface ExportRow {
  Data: string;
  "Nome do analista": string;
  "Horas executadas": number;
  "Nome da demanda": string;
  "Descrição da demanda": string;
  Solicitante: string;
  Setor: string;
  Cliente: string;
  /** Only present when some demand of the export has a branch. */
  Filial?: string;
}

/** ExportRow keys in column order — the header when there are no rows. */
export const EXPORT_COLUMNS: (keyof ExportRow)[] = [
  "Data",
  "Nome do analista",
  "Horas executadas",
  "Nome da demanda",
  "Descrição da demanda",
  "Solicitante",
  "Setor",
  "Cliente",
];

/** Decodes SQL Server `FOR XML PATH` / SharePoint style escape codes (e.g. `_x000D_` for carriage
 *  return) that leak into imported text as literal characters instead of real control characters,
 *  then normalizes the resulting line breaks so the text reads cleanly once exported. */
export function decodeExcelEscapedText(value: string): string {
  if (!value) return value;
  return value
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Entries of the same day with the same texts become one, with their minutes added up, in the place
 * of the first one. `fieldsOf` lists what has to match, day included.
 */
export function mergeSameActivity<T extends { minutes: number }>(entries: T[], fieldsOf: (entry: T) => string[]): T[] {
  const merged = new Map<string, T>();
  for (const entry of entries) {
    const key = JSON.stringify(fieldsOf(entry).map((field) => field.trim()));
    const first = merged.get(key);
    merged.set(key, first ? { ...first, minutes: first.minutes + entry.minutes } : entry);
  }
  return [...merged.values()];
}

/**
 * Rows of an export, one per activity of a day (see mergeSameActivity); the "Filial" column (last)
 * only shows up when some demand has a branch.
 */
export function toExportRows(demands: DemandForExport[]): ExportRow[] {
  const withBranch = demands.some((d) => d.branch);
  const entries = demands.map((d) => ({
    minutes: d.durationMinutes,
    row: withBranch ? { ...toExportRow(d), Filial: d.branch?.name ?? "" } : toExportRow(d),
  }));
  return mergeSameActivity(entries, ({ row }) =>
    Object.entries(row)
      .filter(([column]) => column !== "Horas executadas")
      .map(([, value]) => String(value)),
  ).map(({ row, minutes }) => ({ ...row, "Horas executadas": minutes / 60 }));
}

/** Numbers as they are read on screen and in the PDF: at most 2 decimal places. */
export const displayValue = (value: unknown) => (typeof value === "number" ? Math.round(value * 100) / 100 : (value ?? ""));

/** Column order matches the required export spec exactly — reused by both XLSX and PDF so the two
 *  formats never drift out of sync.
 *  Hours carry the exact value (minutes / 60): rounding each row to 2 places makes a month of exactly
 *  50h add up to 49,99 in a spreadsheet SUM. Only the display is rounded. */
export function toExportRow(d: DemandForExport): ExportRow {
  return {
    Data: formatDateOnly(d.date),
    "Nome do analista": joinNames(demandAnalysts(d)),
    "Horas executadas": d.durationMinutes / 60,
    "Nome da demanda": d.name,
    "Descrição da demanda": decodeExcelEscapedText(d.description),
    Solicitante: joinNames(demandRequesters(d)),
    Setor: joinNames(demandDepartments(d)),
    Cliente: d.client?.name ?? "",
  };
}
