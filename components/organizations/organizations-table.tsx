"use client"

import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { ColorBadge } from "@/components/shared/color-badge"
import { useUrlParams } from "@/hooks/use-url-params"
import type { PaginationMeta } from "@/types/common"

type Row = {
  id: string
  name: string
  slug: string
  document: string | null
  plan: string
  status: boolean
  deleted: boolean
  createdAt: string
  users: number
  clients: number
  demands: number
  projects: number
}

const columns: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Nome" },
  { accessorKey: "slug", header: "Identificador" },
  { accessorKey: "document", header: "Documento", cell: ({ row }) => row.original.document || "—" },
  { accessorKey: "plan", header: "Plano" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) =>
      row.original.deleted ? (
        <ColorBadge label="Excluída" color="#ef4444" />
      ) : (
        <ColorBadge label={row.original.status ? "Ativado" : "Desativado"} color={row.original.status ? "#22c55e" : "#6b7280"} />
      ),
  },
  { accessorKey: "users", header: "Usuários" },
  { accessorKey: "clients", header: "Clientes" },
  { accessorKey: "demands", header: "Demandas" },
  { accessorKey: "projects", header: "Projetos" },
  { accessorKey: "createdAt", header: "Criada em" },
]

export function OrganizationsTable({ data, meta }: { data: Row[]; meta: PaginationMeta }) {
  const { searchParams, isPending, pushParams, navigate } = useUrlParams()
  const [field, direction] = (searchParams.get("sort") ?? "name:asc").split(":")

  return (
    <DataTable
      refreshing={isPending}
      columns={columns}
      data={data}
      page={meta.page}
      pageSize={meta.pageSize}
      total={meta.total}
      pageCount={meta.totalPages}
      onPageChange={(p) => pushParams({ page: p })}
      onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
      searchPlaceholder="Buscar por nome, identificador ou documento..."
      searchDefaultValue={searchParams.get("search") ?? ""}
      onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
      sort={{ field, direction: direction as "asc" | "desc" }}
      onSortChange={(s) => pushParams({ sort: `${s.field}:${s.direction}`, page: 1 })}
      sortableColumns={["name", "slug", "plan", "status", "createdAt"]}
      onRowClick={(row) => navigate(`/admin/organizations/${row.id}`)}
    />
  )
}
