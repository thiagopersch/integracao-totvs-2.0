"use server"

import { updateTag } from "@/lib/cache-invalidate";
import { expenseService } from "@/services/expense.service";
import { attachmentError } from "@/lib/demand-attachments";
import { storePrivateFile } from "@/lib/private-file";
import { auditService } from "@/services/audit.service";
import { createExpenseSchema, updateExpenseSchema } from "@/schemas/expense.schema";
import { requirePermission } from "@/lib/rbac";
import { formatBlockingReferences } from "@/lib/entity-relations";

/** Absent (mobile app) keeps the stored value; empty clears it. */
const optionalText = (formData: FormData, key: string) =>
  formData.has(key) ? (formData.get(key) as string).trim() || null : undefined;

function parseExpenseForm(formData: FormData) {
  return {
    category: formData.get("category") as string,
    description: formData.get("description") as string,
    amount: formData.get("amount") ? Number(formData.get("amount")) : undefined,
    period: formData.get("period") as string,
    supplier: optionalText(formData, "supplier"),
    notes: optionalText(formData, "notes"),
    dueDate: optionalText(formData, "dueDate"),
    paidAt: optionalText(formData, "paidAt"),
    // Absent (mobile app) keeps the stored value.
    reimbursable: formData.has("reimbursable") ? formData.get("reimbursable") === "true" : undefined,
    recurring: formData.has("recurring") ? formData.get("recurring") === "true" : undefined,
    // Empty = general expense, not tied to a client (clears it on update).
    clientId: (formData.get("clientId") as string) || null,
    projectId: (formData.get("projectId") as string) || null,
  };
}

/** Stores the chosen receipt; null when none was sent. */
async function saveReceipt(formData: FormData, organizationId: string) {
  const file = formData.get("receipt");
  if (!(file instanceof File) || file.size === 0) return null;
  const invalid = attachmentError(file);
  if (invalid) throw new Error(invalid);
  return { receiptUrl: await storePrivateFile(file, `expenses/${organizationId}`), receiptName: file.name.slice(-200) };
}

export async function launchRecurringExpenses(period: string) {
  const { organizationId, allowedClientIds, userId } = await requirePermission("expenses", "create");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return { success: false as const, error: "Mês inválido" };
  const count = await expenseService.launchRecurring(period, organizationId, allowedClientIds, userId ?? null);
  if (count) {
    await auditService.log({ action: "CREATE", entity: "Expense", entityId: period, newData: { recurring: true, count, period } });
    revalidateExpenses();
  }
  return { success: true as const, count };
}

function revalidateExpenses() {
  updateTag("expenses");
  updateTag("dashboard");
}

export async function createExpense(formData: FormData) {
  const { organizationId, allowedClientIds, userId } = await requirePermission("expenses", "create");
  const parsed = createExpenseSchema.safeParse(parseExpenseForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const receipt = await saveReceipt(formData, organizationId);
    const entity = await expenseService.create(parsed.data, organizationId, allowedClientIds, userId ?? null, receipt);
    await auditService.log({
      action: "CREATE",
      entity: "Expense",
      entityId: entity.id,
      newData: { category: entity.category, amount: entity.amount, period: entity.period },
    });
    revalidateExpenses();
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateExpense(id: string, formData: FormData) {
  const { organizationId, allowedClientIds } = await requirePermission("expenses", "update");
  const parsed = updateExpenseSchema.safeParse(parseExpenseForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const receipt = await saveReceipt(formData, organizationId);
    const entity = await expenseService.update(id, parsed.data, organizationId, allowedClientIds, receipt);
    await auditService.log({
      action: "UPDATE",
      entity: "Expense",
      entityId: id,
      newData: { category: entity.category, amount: entity.amount, period: entity.period },
    });
    revalidateExpenses();
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function setExpenseApproval(id: string, approved: boolean) {
  const { organizationId, allowedClientIds, userId } = await requirePermission("expenses", "approve");
  try {
    await expenseService.setApproval(id, approved, userId!, organizationId, allowedClientIds);
    await auditService.log({ action: "UPDATE", entity: "Expense", entityId: id, newData: { approval: approved ? "APPROVED" : "REJECTED" } });
    revalidateExpenses();
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function setExpensePaid(id: string, paidAt: string | null) {
  const { organizationId, allowedClientIds } = await requirePermission("expenses", "update");
  if (paidAt !== null && !createExpenseSchema.shape.paidAt.safeParse(paidAt).success) return { success: false, error: "Data inválida" };
  try {
    await expenseService.setPaid(id, paidAt, organizationId, allowedClientIds);
    await auditService.log({ action: "UPDATE", entity: "Expense", entityId: id, newData: { paidAt } });
    revalidateExpenses();
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteExpense(id: string) {
  const { organizationId, allowedClientIds } = await requirePermission("expenses", "delete");
  try {
    await expenseService.remove(id, organizationId, allowedClientIds);
    await auditService.log({ action: "DELETE", entity: "Expense", entityId: id });
    revalidateExpenses();
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteExpenses(ids: string[]) {
  const { organizationId, allowedClientIds, userId } = await requirePermission("expenses", "delete");
  try {
    const result = await expenseService.bulkDelete(ids, organizationId, allowedClientIds);
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "Expense",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("Expense", result.blocked, organizationId, userId);
    }
    revalidateExpenses();
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
