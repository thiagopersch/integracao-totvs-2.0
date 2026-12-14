"use server";

import { updateTag } from "@/lib/cache-invalidate";
import { requirePermission } from "@/lib/rbac";
import { listAllClients } from "@/actions/admin/clients";
import { listAllAnalysts } from "@/actions/analysts";
import { listAllRequesters } from "@/actions/requesters";
import { listAllDepartments } from "@/actions/departments";
import { listAllDemandTypes } from "@/actions/demand-types";
import { listAllBranches } from "@/actions/branches";
import { auditService } from "@/services/audit.service";
import { importService, ImportPartialFailure, type ImportCandidates } from "@/services/import.service";
import { contractUsageService } from "@/services/contract-usage.service";
import { demandSheetSyncService } from "@/services/demand-sheet-sync.service";
import { commitDemandImportSchema } from "@/schemas/demand-import.schema";
import type { ParsedDemandRow } from "@/schemas/demand-import.schema";

const MAX_IMPORT_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".xlsx", ".xls", ".csv"];

async function loadImportCandidates(): Promise<ImportCandidates> {
  const [clients, analysts, requesters, departments, demandTypes, branches] = await Promise.all([
    listAllClients(),
    listAllAnalysts(),
    listAllRequesters(),
    listAllDepartments(),
    listAllDemandTypes(),
    listAllBranches(),
  ]);

  return {
    clients: clients.map((c) => ({ id: c.id, name: c.name, aliases: [c.legalName] })),
    branches: branches.filter((b) => b.status).map((b) => ({ id: b.id, clientId: b.clientId, name: b.name })),
    analysts: analysts.map((a) => ({ id: a.id, name: a.name })),
    requesters: requesters.map((r) => ({ id: r.id, name: r.name })),
    departments: departments.map((d) => ({ id: d.id, name: d.name })),
    demandTypes: demandTypes.map((t) => ({ id: t.id, name: t.name })),
  };
}

export async function parseDemandImport(
  formData: FormData
): Promise<{ success: true; fileName: string; rows: ParsedDemandRow[] } | { success: false; error: string }> {
  await requirePermission("demands", "create");

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { success: false, error: "Nenhum arquivo selecionado" };
  if (file.size > MAX_IMPORT_FILE_SIZE) return { success: false, error: "Arquivo excede o limite de 5MB" };
  const hasValidExtension = ALLOWED_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext));
  if (!hasValidExtension) return { success: false, error: "Formato inválido. Envie um arquivo .xlsx, .xls ou .csv" };

  try {
    const buffer = await file.arrayBuffer();
    const parsedWorkbook = importService.parseWorkbook(buffer);

    const validationError = importService.validateWorkbook(parsedWorkbook);
    if (validationError) return { success: false, error: validationError };

    const candidates = await loadImportCandidates();
    const parsedRows = importService.matchRows(parsedWorkbook.rows, candidates);
    return { success: true, fileName: file.name, rows: parsedRows };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function commitDemandImport(
  input: unknown
): Promise<
  | { success: true; createdCount: number; updatedCount: number }
  | { success: false; error: string; rowErrors?: { rowNumber: number; message: string }[] }
> {
  const ctx = await requirePermission("demands", "create");

  const parsed = commitDemandImportSchema.safeParse(input);
  if (!parsed.success) {
    const rowErrors = parsed.error.issues
      .map((issue) => {
        const rowIndex = typeof issue.path[1] === "number" ? issue.path[1] : null;
        const row = rowIndex !== null ? (input as { rows?: { rowNumber?: number }[] })?.rows?.[rowIndex] : null;
        return row?.rowNumber !== undefined ? { rowNumber: row.rowNumber, message: issue.message } : null;
      })
      .filter((e): e is { rowNumber: number; message: string } => e !== null);
    return { success: false, error: "Dados inválidos", rowErrors };
  }

  // Scheduled up front (runs only after the response) so rows committed before a partial failure
  // are still checked against their contracts' monthly hours.
  contractUsageService.scheduleCheck(
    ctx.organizationId,
    parsed.data.rows.map((row) => ({ clientId: row.clientId, date: new Date(row.date), trigger: "demand" as const }))
  );
  demandSheetSyncService.scheduleDemandsChanged(ctx.organizationId, { clientIds: parsed.data.rows.map((row) => row.clientId) });

  try {
    const result = await importService.bulkCreate(parsed.data.rows, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({
      action: "CREATE",
      entity: "Demand",
      entityId: "bulk-import",
      newData: { createdCount: result.createdCount, updatedCount: result.updatedCount },
    });
    updateTag("demands");
    updateTag("contracts");
    updateTag("dashboard");
    return { success: true, createdCount: result.createdCount, updatedCount: result.updatedCount };
  } catch (error) {
    if (error instanceof ImportPartialFailure) {
      return { success: false, error: error.message, rowErrors: error.rowErrors };
    }
    return { success: false, error: (error as Error).message };
  }
}
