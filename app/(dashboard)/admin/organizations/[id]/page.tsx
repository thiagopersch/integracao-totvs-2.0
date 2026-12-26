import { Suspense } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { LinkUserButton } from "@/components/organizations/organization-actions"
import { FieldList, OrganizationRecords } from "@/components/organizations/organization-records"
import { PageHeader } from "@/components/shared/page-header"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { requirePlatformAdmin } from "@/lib/platform-admin"
import { cn } from "@/lib/utils"
import { auditService } from "@/services/audit.service"
import { organizationDataService } from "@/services/organization-data.service"

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }

export default function OrganizationPage(props: Props) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <Content {...props} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Props) {
  const ctx = await requirePlatformAdmin()
  const [{ id }, query] = await Promise.all([params, searchParams])
  const overview = await organizationDataService.overview(id)
  if (!overview) notFound()

  const [field, direction] = (query.sort ?? "").split(":")
  const records = query.model
    ? await organizationDataService.records(id, query.model, {
        page: Number(query.page) || 1,
        pageSize: Number(query.pageSize) || 10,
        search: query.search,
        sort: field ? { field, direction: direction as "asc" | "desc" } : undefined,
      })
    : null

  // Who looked at which organization stays on record, once per table opened (not per page or sort).
  if (!query.page && !query.sort && !query.search) {
    await auditService.log({
      action: "VIEW",
      entity: "Organization",
      entityId: id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: { model: query.model ?? "resumo" },
    })
  }

  const filled = overview.tables.filter((t) => t.count > 0)
  const empty = overview.tables.filter((t) => t.count === 0)

  return (
    <>
      <PageHeader title={overview.name} description="Dados da organização, somente leitura. Senhas, chaves e tokens ficam ocultos.">
        <Link href="/admin/organizations" className="text-sm text-primary underline">
          Voltar para a lista
        </Link>
        <LinkUserButton organizationId={id} />
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Dados da organização" className="max-h-[70dvh] space-y-0.5 overflow-y-auto rounded-xl border p-2 text-sm">
          <Item href={`/admin/organizations/${id}`} active={!query.model} label="Cadastro" />
          {filled.map((t) => (
            <Item key={t.model} href={`/admin/organizations/${id}?model=${t.model}`} active={query.model === t.model} label={t.label} count={t.count} />
          ))}
          {empty.length > 0 && <p className="px-2 pt-3 text-xs text-muted-foreground">Sem registros: {empty.map((t) => t.label).join(", ")}</p>}
        </nav>

        <section className="min-w-0">
          {records ? (
            <>
              <h2 className="mb-3 font-heading text-lg font-semibold">{records.label}</h2>
              <OrganizationRecords
                key={query.model}
                label={records.label}
                columns={records.columns}
                sortable={records.sortable}
                rows={records.rows}
                meta={records.meta}
              />
            </>
          ) : (
            <FieldList values={overview.fields} />
          )}
        </section>
      </div>
    </>
  )
}

function Item({ href, active, label, count }: { href: string; active: boolean; label: string; count?: number }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn("flex items-center justify-between gap-2 rounded-md px-2 py-1.5", active ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted")}
    >
      <span className="truncate">{label}</span>
      {count !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{count}</span>}
    </Link>
  )
}
