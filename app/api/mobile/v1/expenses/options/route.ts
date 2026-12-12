import { listAllClients } from "@/actions/admin/clients"
import { listExpenseCategories } from "@/queries/expenses"
import { requirePermission } from "@/lib/rbac"
import { mobileRoute } from "@/lib/mobile-api"

/** Expense form: categories already used (suggestions) and the user's clients. */
export const GET = mobileRoute(async () => {
  const ctx = await requirePermission("expenses", "read")
  const [categories, clients] = await Promise.all([listExpenseCategories(ctx.organizationId), listAllClients()])
  return {
    categories,
    clients: clients.map((c) => ({ id: c.id, name: c.name, color: c.color, active: c.status !== false })),
  }
})
