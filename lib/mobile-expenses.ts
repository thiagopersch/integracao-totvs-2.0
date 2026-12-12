/** Expense fields the mobile app shows (app/api/mobile/v1/expenses). */
export function serializeExpense(e: {
  id: string
  category: string
  description: string
  amount: number
  period: string
  clientId: string | null
  projectId: string | null
  client: { id: string; name: string; color: string } | null
  project: { id: string; name: string } | null
  createdAt: Date
}) {
  return {
    id: e.id,
    category: e.category,
    description: e.description,
    amount: e.amount,
    period: e.period,
    clientId: e.clientId,
    projectId: e.projectId,
    client: e.client,
    project: e.project,
    createdAt: e.createdAt,
  }
}
