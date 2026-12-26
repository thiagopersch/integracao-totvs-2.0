// Cached reads used by Server Components. Deliberately NOT a "use server" module: every export of a
// "use server" file is a public POST endpoint, and these take organizationId/allowedClientIds as
// trusted arguments (a requirement of "use cache", which can't read the session) — exposing them
// would let a caller read another tenant's data. Callers resolve the request context first.

import { cacheTag } from "next/cache";
import { expenseService } from "@/services/expense.service";
import { expenseCategoryService } from "@/services/expense-category.service";
import type { ListParams } from "@/types/common";

export async function listExpenses(params: ListParams, organizationId: string, allowedClientIds: string[]) {
  "use cache";
  cacheTag("expenses");
  return expenseService.list(params, organizationId, allowedClientIds);
}

export async function listExpenseCategories(organizationId: string) {
  "use cache";
  cacheTag("expenses");
  return expenseCategoryService.activeNames(organizationId);
}

export async function listExpenseCategoryRecords(params: ListParams, organizationId: string) {
  "use cache";
  cacheTag("expenses");
  return expenseCategoryService.list(params, organizationId);
}

export async function listExpenseSuggestions(organizationId: string, allowedClientIds: string[]) {
  "use cache";
  cacheTag("expenses");
  return expenseService.suggestions(organizationId, allowedClientIds);
}
