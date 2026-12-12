"use server"

import { updateTag } from "@/lib/cache-invalidate";
import { expenseService } from "@/services/expense.service";
import { auditService } from "@/services/audit.service";
import { createExpenseSchema, updateExpenseSchema } from "@/schemas/expense.schema";
import { requirePermission } from "@/lib/rbac";
import { formatBlockingReferences } from "@/lib/entity-relations";

function parseExpenseForm(formData: FormData) {
  return {
    category: formData.get("category") as string,
    description: formData.get("description") as string,
    amount: formData.get("amount") ? Number(formData.get("amount")) : undefined,
    period: formData.get("period") as string,
    // Empty = general expense, not tied to a client (clears it on update).
    clientId: (formData.get("clientId") as string) || null,
    projectId: (formData.get("projectId") as string) || null,
  };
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
    const entity = await expenseService.create(parsed.data, organizationId, allowedClientIds, userId ?? null);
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
    const entity = await expenseService.update(id, parsed.data, organizationId, allowedClientIds);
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
