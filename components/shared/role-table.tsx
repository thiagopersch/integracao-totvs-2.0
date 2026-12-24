"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import type { ColumnDef } from "@tanstack/react-table"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { Button, buttonVariants } from "@/components/ui/button"
import { CompareRolesDialog } from "@/components/roles/compare-roles-dialog"
import { Badge } from "@/components/ui/badge"
import { TruncatedText } from "@/components/shared/truncated-text"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Plus } from "lucide-react"
import { deleteRole } from "@/actions/admin/roles"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"

const BASE_HREF = "/admin/roles"

type RoleRow = {
  id: string
  name: string
  description: string | null
  isSystem: boolean
  _count: { rolePermissions: number; userRoles: number }
  /** Sidebar modules the role reaches, in menu order. */
  modules: string[]
}

interface RoleTableProps {
  data: RoleRow[]
}

const SORTABLE_COLUMNS = ["name", "description", "permissionsCount", "usersCount"]

export function RoleTable({ data }: RoleTableProps) {
  const { router, deleteDialog, setDeleteDialog, handleDelete, isPending, optimisticRows } = useCrudTable<RoleRow>({
    deleteAction: deleteRole,
    deleteSuccessMessage: "Papel excluído com sucesso",
  })
  const canCreate = useHasPermission("roles", "create")
  const canUpdate = useHasPermission("roles", "update")
  const canDelete = useHasPermission("roles", "delete")
  const [search, setSearch] = useState("")
  const [comparing, setComparing] = useState(false)

  const filteredData = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return data
    return data.filter(
      (role) => role.name.toLowerCase().includes(term) || (role.description || "").toLowerCase().includes(term)
    )
  }, [data, search])

  const columns: ColumnDef<RoleRow>[] = useMemo(() => {
    const columns: ColumnDef<RoleRow>[] = [
      {
        accessorKey: "name",
        header: "Nome",
        cell: ({ row }) => (
          <div className="flex items-center gap-2 font-medium">
            <Link href={`${BASE_HREF}/${row.original.id}`} className="min-w-0 hover:underline">
              <TruncatedText text={row.original.name} />
            </Link>
            {row.original.isSystem && (
              <Badge variant="secondary" className="shrink-0">
                sistema
              </Badge>
            )}
          </div>
        ),
      },
      {
        accessorKey: "description",
        header: "Descrição",
        cell: ({ row }) => <TruncatedText text={row.original.description || "-"} className="text-muted-foreground" />,
      },
      {
        id: "modules",
        header: "Módulos",
        enableSorting: false,
        cell: ({ row }) => {
          const modules = row.original.modules
          const shown = modules.slice(0, 3)
          return (
            <div className="flex flex-wrap items-center gap-1">
              {shown.map((module) => (
                <Badge key={module} variant="outline">
                  {module}
                </Badge>
              ))}
              {modules.length > shown.length && (
                <WithTooltip label={modules.slice(shown.length).join(", ")}>
                  <Badge variant="outline">+{modules.length - shown.length}</Badge>
                </WithTooltip>
              )}
              {modules.length === 0 && <span className="text-muted-foreground">-</span>}
            </div>
          )
        },
      },
      {
        id: "permissionsCount",
        accessorFn: (row) => row._count.rolePermissions,
        header: "Permissões",
      },
      {
        id: "usersCount",
        accessorFn: (row) => row._count.userRoles,
        header: "Usuários",
      },
    ]

    const actionsColumn: ColumnDef<RoleRow> = {
      id: "actions",
      cell: ({ row }) => (
        <EntityActionsCell
          onEdit={canUpdate ? () => router.push(`${BASE_HREF}/${row.original.id}`) : undefined}
          onDelete={
            canDelete && !row.original.isSystem ? () => setDeleteDialog({ open: true, id: row.original.id }) : undefined
          }
        />
      ),
    }
    if (canUpdate || canDelete) columns.push(actionsColumn)
    return columns
  }, [canUpdate, canDelete, router, setDeleteDialog])

  const newButton = (
    <Link href={`${BASE_HREF}/new`} className={buttonVariants()}>
      <Plus className="h-4 w-4 mr-2" /> Novo Papel
    </Link>
  )

  return (
    <>
      <PageHeader
        title="Papéis e Permissões"
        description="Gerenciar papéis (roles) e as permissões concedidas a cada um"
      />

      <div className="px-6 pb-6">
        <DataTable
          refreshing={isPending}
          columns={columns}
          data={optimisticRows(filteredData)}
          searchPlaceholder="Buscar por nome ou descrição..."
          searchDefaultValue={search}
          onSearch={setSearch}
          toolbarActions={
            <>
              <Button variant="outline" onClick={() => setComparing(true)}>
                Comparar papéis
              </Button>
              {canCreate && newButton}
            </>
          }
          sortableColumns={SORTABLE_COLUMNS}
        />
      </div>

      {comparing && <CompareRolesDialog onClose={() => setComparing(false)} />}

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir Papel"
        description="Tem certeza que deseja excluir este papel? Esta ação não pode ser revertida."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
