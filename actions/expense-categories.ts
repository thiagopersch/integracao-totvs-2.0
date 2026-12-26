"use server";

import { updateTag } from "@/lib/cache-invalidate";
import { requirePermission } from "@/lib/rbac";
import { formatBlockingReferences } from "@/lib/entity-relations";
import { auditService } from "@/services/audit.service";
import { expenseCategoryService } from "@/services/expense-category.service";
import { expenseCategorySchema, type ExpenseCategoryInput } from "@/schemas/expense-category.schema";

// Categories belong to the expense screen, so they share the "expenses" permissions.

const revalidate = () => {
  updateTag("expenses");
  updateTag("dashboard");
};

export async function saveExpenseCategory(id: string | null, input: ExpenseCategoryInput) {
  const { organizationId } = await requirePermission("expenses", id ? "update" : "create");
  const parsed = expenseCategorySchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Dados inválidos" };
  try {
    const category = id
      ? await expenseCategoryService.update(id, parsed.data, organizationId)
      : await expenseCategoryService.create(parsed.data, organizationId);
    await auditService.log({ action: id ? "UPDATE" : "CREATE", entity: "ExpenseCategory", entityId: category.id, newData: parsed.data });
    revalidate();
    return { success: true as const };
  } catch (error) {
    return { success: false as const, error: (error as Error).message };
  }
}

export async function setExpenseCategoryStatus(id: string, status: boolean) {
  const { organizationId } = await requirePermission("expenses", "update");
  try {
    await expenseCategoryService.setStatus(id, status, organizationId);
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "ExpenseCategory", entityId: id });
    revalidate();
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteExpenseCategory(id: string) {
  const { organizationId } = await requirePermission("expenses", "delete");
  try {
    await expenseCategoryService.remove(id, organizationId);
    await auditService.log({ action: "DELETE", entity: "ExpenseCategory", entityId: id });
    revalidate();
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteExpenseCategories(ids: string[]) {
  const { organizationId, userId } = await requirePermission("expenses", "delete");
  try {
    const result = await expenseCategoryService.bulkDelete(ids, organizationId);
    if (result.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "ExpenseCategory",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    revalidate();
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
