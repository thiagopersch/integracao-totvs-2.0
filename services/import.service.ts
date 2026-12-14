import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { assertClientAllowed } from "@/lib/client-access";
import { matchName, type FuzzyCandidate } from "@/lib/fuzzy-match";
import type { FieldMatch, ParsedDemandRow } from "@/schemas/demand-import.schema";
import type { CommitDemandImportRow } from "@/schemas/demand-import.schema";

export interface ImportCandidates {
  clients: FuzzyCandidate[];
  /** Active branches, matched only within the client of the row. */
  branches?: (FuzzyCandidate & { clientId: string })[];
  analysts: FuzzyCandidate[];
  requesters: FuzzyCandidate[];
  departments: FuzzyCandidate[];
  demandTypes: FuzzyCandidate[];
}

type CanonicalField =
  | "date"
  | "analyst"
  | "hours"
  | "name"
  | "description"
  | "requester"
  | "department"
  | "client"
  | "branch"
  | "demandType"
  | "priority"
  | "status";

/**
 * Real-world spreadsheets (e.g. partner-provided monthly timesheets like the "Rubeus" apontamento
 * template) don't share a single fixed header label — "DEMANDA" vs "Nome da demanda", "DESCRIÇÃO "
 * vs "Descrição da demanda" — so every accepted spreadsheet header is normalized (trim + uppercase)
 * and matched against this alias list rather than requiring an exact column name.
 */
const HEADER_ALIASES: Record<CanonicalField, string[]> = {
  date: ["DATA"],
  analyst: ["NOME DO ANALISTA", "ANALISTA"],
  hours: ["HORAS EXECUTADAS", "HORAS"],
  name: ["NOME DA DEMANDA", "DEMANDA"],
  description: ["DESCRIÇÃO DA DEMANDA", "DESCRIÇÃO"],
  requester: ["SOLICITANTE"],
  department: ["SETOR"],
  client: ["CLIENTE"],
  branch: ["FILIAL"],
  demandType: ["TIPO DE DEMANDA"],
  priority: ["PRIORIDADE"],
  status: ["STATUS"],
};

const REQUIRED_FIELDS: CanonicalField[] = ["date", "analyst", "hours", "name", "description", "client"];
const REQUIRED_FIELD_LABELS: Record<CanonicalField, string> = {
  date: "Data",
  analyst: "Nome do analista / Analista",
  hours: "Horas executadas / Horas",
  name: "Nome da demanda / Demanda",
  description: "Descrição da demanda / Descrição",
  requester: "Solicitante",
  department: "Setor",
  client: "Cliente",
  branch: "Filial",
  demandType: "Tipo de Demanda",
  priority: "Prioridade",
  status: "Status",
};

const PRIORITY_LABELS: Record<string, string> = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };
const STATUS_LABELS: Record<string, string> = { PENDING: "Pendente", IN_PROGRESS: "Em Andamento", COMPLETED: "Concluída", CANCELLED: "Cancelada" };

/** How many leading rows of a sheet to scan for a header row before giving up on that sheet
 *  (spreadsheets like the Rubeus template have a title/metadata block above the real header). */
const HEADER_SCAN_LIMIT = 30;

function normalizeHeaderCell(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

function isBlankRow(row: unknown[]): boolean {
  return row.every((cell) => String(cell ?? "").trim() === "");
}

/**
 * Filters out rows that aren't real demand entries — trailing "TOTAL DE HORAS..." footer rows
 * (common in partner timesheet templates), or stray rows left over from a merged/filled-down
 * column with no other content. A genuine data row always has name, description and client filled,
 * so requiring at least one of those to be non-blank is enough to drop footers without risking a
 * real (if incomplete) row silently disappearing instead of being flagged as an error.
 */
function isFillerRow(values: Partial<Record<CanonicalField, unknown>>): boolean {
  const name = String(values.name ?? "").trim();
  const description = String(values.description ?? "").trim();
  const client = String(values.client ?? "").trim();
  return !name && !description && !client;
}

function findColumnMap(headerRow: unknown[]): Map<CanonicalField, number> | null {
  const normalizedCells = headerRow.map(normalizeHeaderCell);
  const map = new Map<CanonicalField, number>();
  for (const field of Object.keys(HEADER_ALIASES) as CanonicalField[]) {
    const idx = normalizedCells.findIndex((cell) => HEADER_ALIASES[field].includes(cell));
    if (idx !== -1) map.set(field, idx);
  }
  return REQUIRED_FIELDS.every((f) => map.has(f)) ? map : null;
}

function reverseLabel(labels: Record<string, string>, raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  const entry = Object.entries(labels).find(([, label]) => label.toLowerCase() === normalized);
  if (entry) return entry[0];
  const byKey = Object.keys(labels).find((key) => key.toLowerCase() === normalized);
  return byKey ?? null;
}

/** Accepts a real Excel date cell (SheetJS `cellDates: true` already converts date-formatted
 *  serials to `Date`) or DD/MM/YYYY text (a user-retyped cell, matching `formatDateOnly`'s output). */
function parseImportDate(cell: unknown): string | null {
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    return new Date(Date.UTC(cell.getUTCFullYear(), cell.getUTCMonth(), cell.getUTCDate())).toISOString();
  }
  const raw = String(cell ?? "").trim();
  const match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formatCellForDisplay(cell: unknown): string {
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const day = String(cell.getUTCDate()).padStart(2, "0");
    const month = String(cell.getUTCMonth() + 1).padStart(2, "0");
    return `${day}/${month}/${cell.getUTCFullYear()}`;
  }
  return String(cell ?? "").trim();
}

/** Cells arrive as native numbers (SheetJS default) or, for hand-edited text, comma/period decimals. */
function parseImportHours(cell: unknown): number | null {
  if (typeof cell === "number") return cell > 0 ? cell : null;
  const raw = String(cell ?? "").trim().replace(",", ".");
  if (!raw) return null;
  const value = parseFloat(raw);
  return Number.isNaN(value) || value <= 0 ? null : value;
}

function fieldMatch(rawValue: string, candidates: FuzzyCandidate[]): FieldMatch {
  const raw = rawValue.trim();
  const result = matchName(raw, candidates);
  return { rawValue: raw, matchedId: result.matchedId, status: result.status, candidates: result.candidates };
}

interface SheetRow {
  sheetName: string;
  sheetRowIndex: number;
  values: Partial<Record<CanonicalField, unknown>>;
}

export interface ParsedWorkbook {
  rows: SheetRow[];
  headerFound: boolean;
}

/** Keeps each bulk-import transaction short enough to stay well under Prisma's interactive
 *  transaction timeout regardless of how large the imported spreadsheet is. */
const BULK_IMPORT_BATCH_SIZE = 40;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** Identifies "the same demand" for import duplicate detection/overwrite — see `bulkCreate`. */
function duplicateKey(fields: {
  date: Date;
  clientId: string;
  branchId?: string | null;
  analystIds: string[];
  name: string;
  durationMinutes: number;
  requesterIds: string[];
  departmentIds: string[];
}): string {
  const ids = (list: string[]) => [...list].sort().join(",");
  return [
    fields.date.toISOString(),
    fields.clientId,
    fields.branchId ?? "",
    ids(fields.analystIds),
    fields.name,
    fields.durationMinutes,
    ids(fields.requesterIds),
    ids(fields.departmentIds),
  ].join("|");
}

export const importService = {
  /**
   * Scans every sheet of the workbook for a header row (via `HEADER_ALIASES`) and collects the
   * data rows below it — supports multi-tab monthly timesheets (one sheet per month) where each
   * sheet carries its own metadata block before the real column headers, and silently skips any
   * sheet where no recognizable header row is found (e.g. a summary/cover sheet).
   */
  parseWorkbook(buffer: ArrayBuffer): ParsedWorkbook {
    const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
    const rows: SheetRow[] = [];
    let headerFound = false;

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
      if (!matrix.length) continue;

      let columnMap: Map<CanonicalField, number> | null = null;
      let headerRowIndex = -1;
      const scanLimit = Math.min(matrix.length, HEADER_SCAN_LIMIT);
      for (let i = 0; i < scanLimit; i++) {
        const map = findColumnMap(matrix[i]);
        if (map) {
          columnMap = map;
          headerRowIndex = i;
          break;
        }
      }
      if (!columnMap) continue;
      headerFound = true;

      for (let i = headerRowIndex + 1; i < matrix.length; i++) {
        const row = matrix[i];
        if (isBlankRow(row)) continue;
        const values: Partial<Record<CanonicalField, unknown>> = {};
        for (const [field, idx] of columnMap) values[field] = row[idx];
        if (isFillerRow(values)) continue;
        rows.push({ sheetName: sheetName.trim(), sheetRowIndex: i + 1, values });
      }
    }

    return { rows, headerFound };
  },

  validateWorkbook(parsed: ParsedWorkbook): string | null {
    if (!parsed.headerFound) {
      const labels = REQUIRED_FIELDS.map((f) => REQUIRED_FIELD_LABELS[f]).join(", ");
      return `Não foi possível localizar as colunas obrigatórias (${labels}) em nenhuma aba da planilha.`;
    }
    if (!parsed.rows.length) return "A planilha não contém linhas de dados para importar.";
    return null;
  },

  matchRows(sheetRows: SheetRow[], candidates: ImportCandidates): ParsedDemandRow[] {
    return sheetRows.map((sheetRow, index) => {
      const rowNumber = index + 1;
      const v = sheetRow.values;
      const errors: string[] = [];

      const dateRaw = formatCellForDisplay(v.date);
      const dateParsed = parseImportDate(v.date);
      if (!dateParsed) errors.push(`Data inválida: "${dateRaw}"`);

      const hoursRaw = formatCellForDisplay(v.hours);
      const hoursParsed = parseImportHours(v.hours);
      if (!hoursParsed) errors.push(`Horas inválidas: "${hoursRaw}"`);

      const name = String(v.name ?? "").trim();
      if (!name) errors.push("Nome da demanda é obrigatório");

      const description = String(v.description ?? "").trim();
      if (!description) errors.push("Descrição da demanda é obrigatória");

      const client = fieldMatch(String(v.client ?? ""), candidates.clients);
      if (!client.rawValue) errors.push("Cliente é obrigatório");

      const branch = fieldMatch(
        String(v.branch ?? ""),
        (candidates.branches ?? []).filter((b) => b.clientId === client.matchedId)
      );

      const analyst = fieldMatch(String(v.analyst ?? ""), candidates.analysts);
      if (!analyst.rawValue) errors.push("Analista é obrigatório");

      const requester = fieldMatch(String(v.requester ?? ""), candidates.requesters);
      const department = fieldMatch(String(v.department ?? ""), candidates.departments);

      const demandTypeRaw = String(v.demandType ?? "");
      const demandType = demandTypeRaw.trim()
        ? fieldMatch(demandTypeRaw, candidates.demandTypes)
        : { rawValue: "", matchedId: null, status: "unmatched" as const, candidates: [] };

      const priorityRaw = String(v.priority ?? "");
      const priority = (priorityRaw.trim() ? reverseLabel(PRIORITY_LABELS, priorityRaw) : null) ?? "MEDIUM";

      const statusRaw = String(v.status ?? "");
      const status = (statusRaw.trim() ? reverseLabel(STATUS_LABELS, statusRaw) : null) ?? "PENDING";

      return {
        rowNumber,
        sourceLabel: `${sheetRow.sheetName} · linha ${sheetRow.sheetRowIndex}`,
        date: { raw: dateRaw, parsed: dateParsed },
        client,
        branch,
        analyst,
        requester,
        department,
        demandType,
        name,
        description,
        hours: { raw: hoursRaw, parsed: hoursParsed },
        priority: priority as ParsedDemandRow["priority"],
        status: status as ParsedDemandRow["status"],
        errors,
      };
    });
  },

  async bulkCreate(rows: CommitDemandImportRow[], organizationId: string, allowedClientIds: string[]) {
    const rowErrors: { rowNumber: number; message: string }[] = [];
    let createdCount = 0;
    let updatedCount = 0;

    // A demand matching on date + client + analyst + name + hours + requester + department is
    // treated as the same demand re-imported (e.g. a corrected monthly timesheet) and is updated
    // in place instead of creating a duplicate. Resolved once, up front, instead of one
    // `findFirst` per row — on a 100+ row import that N+1 alone was enough to blow past Prisma's
    // 5s interactive-transaction timeout.
    const dates = rows.map((row) => new Date(row.date));
    const existingDemands = await prisma.demand.findMany({
      where: {
        organizationId,
        deletedAt: null,
        date: {
          gte: new Date(Math.min(...dates.map((d) => d.getTime()))),
          lte: new Date(Math.max(...dates.map((d) => d.getTime()))),
        },
      },
      select: {
        id: true,
        date: true,
        clientId: true,
        branchId: true,
        name: true,
        durationMinutes: true,
        demandAnalysts: { select: { analystId: true } },
        demandRequesters: { select: { requesterId: true } },
        demandDepartments: { select: { departmentId: true } },
      },
    });
    const existingIdByKey = new Map(
      existingDemands.map((d) => [
        duplicateKey({
          ...d,
          analystIds: d.demandAnalysts.map((l) => l.analystId),
          requesterIds: d.demandRequesters.map((l) => l.requesterId),
          departmentIds: d.demandDepartments.map((l) => l.departmentId),
        }),
        d.id,
      ])
    );

    const branches = await prisma.branch.findMany({
      where: { organizationId, clientId: { in: [...new Set(rows.map((row) => row.clientId))] }, deletedAt: null, status: true },
      select: { id: true, clientId: true },
    });
    /** Same rule as the demand form: the branch is of the row's client, and required when the client has any. */
    const assertRowBranch = (row: CommitDemandImportRow) => {
      const ofClient = branches.filter((b) => b.clientId === row.clientId);
      if (!row.branchId && ofClient.length) throw new Error("Selecione a filial do cliente");
      if (row.branchId && !ofClient.some((b) => b.id === row.branchId)) throw new Error("Filial não encontrada neste cliente");
    };

    type PreparedRow = {
      rowNumber: number;
      key: string;
      existingId?: string;
      newId: string;
      data: Prisma.DemandCreateManyInput;
      people: { analystIds: string[]; requesterIds: string[]; departmentIds: string[] };
      demandTypeId: string;
    };

    /** Writes a group of rows in ONE transaction: updates one by one (each replaces the type), creates
     *  as a handful of createMany calls (demands + their link rows) instead of 5 inserts per row. */
    const applyGroup = (group: PreparedRow[]) =>
      prisma.$transaction(
        async (tx) => {
          for (const row of group.filter((r) => r.existingId)) {
            await tx.demand.update({
              where: { id: row.existingId },
              data: { ...row.data, demandDemandTypes: { deleteMany: {}, create: [{ demandTypeId: row.demandTypeId }] } },
            });
          }
          const creates = group.filter((r) => !r.existingId);
          if (creates.length === 0) return;
          await tx.demand.createMany({ data: creates.map((r) => ({ ...r.data, id: r.newId })) });
          await tx.demandAnalyst.createMany({ data: creates.flatMap((r) => r.people.analystIds.map((analystId) => ({ demandId: r.newId, analystId }))) });
          await tx.demandRequester.createMany({ data: creates.flatMap((r) => r.people.requesterIds.map((requesterId) => ({ demandId: r.newId, requesterId }))) });
          await tx.demandDepartment.createMany({ data: creates.flatMap((r) => r.people.departmentIds.map((departmentId) => ({ demandId: r.newId, departmentId }))) });
          await tx.demandDemandType.createMany({ data: creates.map((r) => ({ demandId: r.newId, demandTypeId: r.demandTypeId })) });
        },
        { timeout: 15000 }
      );

    const commit = (group: PreparedRow[]) => {
      for (const row of group) {
        if (row.existingId) updatedCount++;
        else {
          existingIdByKey.set(row.key, row.newId);
          createdCount++;
        }
      }
    };

    // Committed in batches, each its own transaction, so one import can't hold a single
    // interactive transaction (and a DB connection) open for as long as the whole file takes to
    // process. Rows succeed or fail independently — a bad row is reported in `rowErrors` without
    // rolling back the rows around it, since the duplicate check above also makes re-running the
    // import after fixing a flagged row safe (already-imported rows just get updated in place).
    //
    // A database error aborts the whole Postgres transaction, so it can't be caught per row inside
    // it (every later statement would fail with "current transaction is aborted" and the counters
    // would report rows that were rolled back). Instead a failed batch is retried row by row, each
    // in its own transaction, which isolates the bad rows.
    for (const batch of chunk(rows, BULK_IMPORT_BATCH_SIZE)) {
      const prepared: PreparedRow[] = [];
      const pendingByKey = new Map<string, PreparedRow>();
      for (const row of batch) {
        try {
          assertClientAllowed(row.clientId, allowedClientIds);
          assertRowBranch(row);
          const data = {
            organizationId,
            name: row.name,
            description: row.description,
            date: new Date(row.date),
            durationMinutes: Math.round(row.hours * 60),
            priority: row.priority,
            status: row.status,
            clientId: row.clientId,
            // Left out when empty, so re-importing never erases a saved branch.
            ...(row.branchId ? { branchId: row.branchId } : {}),
          };
          // A spreadsheet row carries one analyst/requester/department cell each.
          const people = {
            analystIds: [row.analystId],
            requesterIds: row.requesterId ? [row.requesterId] : [],
            departmentIds: row.departmentId ? [row.departmentId] : [],
          };
          const identity = { date: data.date, clientId: row.clientId, name: row.name, durationMinutes: data.durationMinutes, ...people };
          const key = duplicateKey({ ...identity, branchId: row.branchId });
          // Same key twice in one batch: the later row updates the one created by the earlier row.
          const pending = pendingByKey.get(key);
          let existingId = existingIdByKey.get(key) ?? (pending ? pending.existingId ?? pending.newId : undefined);
          if (!existingId && row.branchId) {
            // A demand saved before branches existed is the same demand; only one row can claim it.
            const legacyKey = duplicateKey(identity);
            existingId = existingIdByKey.get(legacyKey);
            existingIdByKey.delete(legacyKey);
          }
          const item: PreparedRow = { rowNumber: row.rowNumber, key, existingId, newId: randomUUID(), data, people, demandTypeId: row.demandTypeId };
          if (pending && !pending.existingId) {
            // Can't update a row that doesn't exist yet in this transaction — fold it into the create.
            pending.data = data;
            pending.demandTypeId = row.demandTypeId;
            updatedCount++;
            continue;
          }
          pendingByKey.set(key, item);
          prepared.push(item);
        } catch (error) {
          rowErrors.push({ rowNumber: row.rowNumber, message: (error as Error).message });
        }
      }
      if (prepared.length === 0) continue;

      try {
        await applyGroup(prepared);
        commit(prepared);
      } catch {
        for (const row of prepared) {
          try {
            await applyGroup([row]);
            commit([row]);
          } catch (error) {
            rowErrors.push({ rowNumber: row.rowNumber, message: (error as Error).message });
          }
        }
      }
    }

    if (rowErrors.length) {
      throw new ImportPartialFailure(rowErrors);
    }

    return { createdCount, updatedCount };
  },
};

export class ImportPartialFailure extends Error {
  constructor(public rowErrors: { rowNumber: number; message: string }[]) {
    super("Falha ao importar uma ou mais linhas");
    this.name = "ImportPartialFailure";
  }
}
