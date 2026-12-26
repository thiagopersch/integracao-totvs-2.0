import { Suspense } from "react"
import Link from "next/link"
import { listExpenses, listExpenseCategories, listExpenseCategoryRecords, listExpenseSuggestions } from "@/queries/expenses"
import { listAllClients } from "@/actions/admin/clients"
import { ExpenseTable } from "@/components/shared/expense-table"
import { ExpenseCategoryTable } from "@/components/shared/expense-category-table"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { getRequestContext } from "@/lib/tenant"
import { cn } from "@/lib/utils"
import type { ListParams } from "@/types/common"

const TABS = [
  { value: "expenses", label: "Lançamentos", href: "/operations/expenses" },
  { value: "categories", label: "Categorias", href: "/operations/expenses?tab=categories" },
]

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
  const tab = params.tab === "categories" ? "categories" : "expenses"
  const list: ListParams = {
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 10,
    search: params.search,
    sort: params.sort ? { field: params.sort.split(":")[0], direction: params.sort.split(":")[1] as "asc" | "desc" } : undefined,
    filters: { category: params.category, client: params.client, payment: params.payment, period: params.period },
  }
  const { organizationId, allowedClientIds } = await getRequestContext()

  return (
    <>
      <PageHeader title="Despesas" description="Despesas operacionais usadas no ROI e na margem do dashboard financeiro" />
      <nav aria-label="Seções" className="mb-4 flex gap-1 border-b">
        {TABS.map((item) => (
          <Link
            key={item.value}
            href={item.href}
            aria-current={tab === item.value ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium",
              tab === item.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {tab === "categories" ? (
        <CategoriesTab list={list} organizationId={organizationId} />
      ) : (
        <LaunchesTab list={list} organizationId={organizationId} allowedClientIds={allowedClientIds} />
      )}
    </>
  )
}

async function CategoriesTab({ list, organizationId }: { list: ListParams; organizationId: string }) {
  const { data, meta } = await listExpenseCategoryRecords(list, organizationId)
  return <ExpenseCategoryTable data={data} meta={meta} />
}

async function LaunchesTab({ list, organizationId, allowedClientIds }: { list: ListParams; organizationId: string; allowedClientIds: string[] }) {
  const [{ data, meta, summary }, clients, categories, suggestions] = await Promise.all([
    listExpenses(list, organizationId, allowedClientIds),
    listAllClients(),
    listExpenseCategories(organizationId),
    listExpenseSuggestions(organizationId, allowedClientIds),
  ])
  return <ExpenseTable data={data} meta={meta} summary={summary} clients={clients} categories={categories} suggestions={suggestions} />
}
