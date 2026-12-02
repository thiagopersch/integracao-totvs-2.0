import { Suspense } from "react"
import { listExpenses, listExpenseCategories } from "@/queries/expenses"
import { listAllClients } from "@/actions/admin/clients"
import { ExpenseTable } from "@/components/shared/expense-table"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"

export default function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <ExpensesContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function ExpensesContent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams
  const { organizationId, allowedClientIds } = await getRequestContext()
  const [{ data, meta }, clients, categories] = await Promise.all([
    listExpenses(
      {
        page: Number(params.page) || 1,
        pageSize: Number(params.pageSize) || 10,
        search: params.search,
        sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
      },
      organizationId,
      allowedClientIds
    ),
    listAllClients(),
    listExpenseCategories(organizationId),
  ])

  return <ExpenseTable data={data} meta={meta} clients={clients} categories={categories} />
}
