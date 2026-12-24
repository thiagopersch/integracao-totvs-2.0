"use client"

import type { BranchOption } from "@/lib/branches"
import { useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { Clock, History, KeyRound, Plus, ShieldOff } from "lucide-react"
import { deleteShareLink, revokeShareLink, rotateShareLink, setShareLinkActive } from "@/actions/admin/share-links"
import { ClientSelect } from "@/components/shared/client-select"
import { ColorBadge } from "@/components/shared/color-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { PageHeader } from "@/components/shared/page-header"
import { RecordUsersCell } from "@/components/shared/record-users-cell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCrudTable } from "@/hooks/use-crud-table"
import { useHasPermission } from "@/hooks/use-permissions"
import { toast } from "@/lib/toast"
import { shareDurationLabel } from "@/lib/share/durations"
import { SHARE_FEATURE_LABELS, type ShareFeature } from "@/lib/share/features"
import { SHARE_STATUS_LABELS } from "@/lib/share/status"
import { formatDate } from "@/utils/format"
import type { PaginationMeta } from "@/types/common"
import { ShareLinkAccessesDialog } from "./share-link-accesses-dialog"
import { ShareLinkCreatedDialog } from "./share-link-created-dialog"
import { ShareLinkFormDialog } from "./share-link-form-dialog"
import { ShareLinkRenewDialog } from "./share-link-renew-dialog"
import { STATUS_COLOR, type ClientOption, type ShareLinkRow, type TbcOption } from "./shared"

const SORTABLE_COLUMNS = ["status", "name", "client", "expiresAt", "lastAccessAt", "accessCount"]
const FILTER_KEYS = ["clientId", "status"] as const
const ALL = "all"

type Filters = Record<(typeof FILTER_KEYS)[number], string>
type CreatedResult = { name: string; token: string; title?: string }

interface Props {
  data: ShareLinkRow[]
  meta: PaginationMeta
  clients: ClientOption[]
  tbcs: TbcOption[]
  branches: BranchOption[]
  /** Admin: show who reaches each link. */
  showUsers?: boolean
}

export function ShareLinkTable({ data, meta, clients, tbcs, branches, showUsers = false }: Props) {
  const { searchParams, deleteDialog, setDeleteDialog, editDialog, setEditDialog, pushParams, handleDelete, handleToggleStatus, optimisticRows, sort, onSortChange, refresh, isPending } =
    useCrudTable<ShareLinkRow>({
      statusKey: "isActive",
      deleteAction: deleteShareLink,
      setStatusAction: setShareLinkActive,
      deleteSuccessMessage: "Link excluído",
      defaultSort: { field: "status", direction: "asc" },
    })
  const canCreate = useHasPermission("share_links", "create")
  const canUpdate = useHasPermission("share_links", "update")
  const canDelete = useHasPermission("share_links", "delete")
  const canRevoke = useHasPermission("share_links", "revoke")

  const [dialogKey, setDialogKey] = useState(0)
  const [created, setCreated] = useState<CreatedResult | null>(null)
  const [renewDialog, setRenewDialog] = useState<{ open: boolean; link?: ShareLinkRow }>({ open: false })
  const [accessesDialog, setAccessesDialog] = useState<{ open: boolean; link?: ShareLinkRow }>({ open: false })
  const [revokeDialog, setRevokeDialog] = useState<{ open: boolean; link?: ShareLinkRow }>({ open: false })
  const [rotateDialog, setRotateDialog] = useState<{ open: boolean; link?: ShareLinkRow }>({ open: false })
  const [working, setWorking] = useState(false)
  const [filters, setFilters] = useState<Filters>(
    () => Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) ?? ""])) as Filters
  )

  async function handleRevoke() {
    const link = revokeDialog.link
    if (!link) return
    setWorking(true)
    const result = await revokeShareLink(link.id)
    setWorking(false)
    setRevokeDialog({ open: false })
    if (!result.success) return void toast.error(result.error || "Erro ao revogar o link")
    toast.success("Link revogado — o acesso foi encerrado")
    refresh()
  }

  async function handleRotate() {
    const link = rotateDialog.link
    if (!link) return
    setWorking(true)
    const result = await rotateShareLink(link.id)
    setWorking(false)
    setRotateDialog({ open: false })
    if (!result.success) return void toast.error(result.error || "Erro ao gerar novo link")
    setCreated({ name: link.name, token: result.token, title: "Novo link gerado" })
    refresh()
  }

  const columns = useMemo<ColumnDef<ShareLinkRow>[]>(() => {
    function openForm(link?: ShareLinkRow) {
      setDialogKey((k) => k + 1)
      setEditDialog({ open: true, entity: link })
    }

    const cols: ColumnDef<ShareLinkRow>[] = [
      {
        accessorKey: "status",
        header: "Status",
        meta: { width: 110, minWidth: 110, flex: 0, exportValue: (row) => SHARE_STATUS_LABELS[row.status] },
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-1 py-1">
            <ColorBadge label={SHARE_STATUS_LABELS[row.original.status]} color={STATUS_COLOR[row.original.status]} />
            {row.original.hasPin && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <KeyRound className="h-3 w-3" /> com código
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "name",
        header: "Nome",
        meta: { flex: 2, minWidth: 200, exportValue: (row) => row.name },
        cell: ({ row }) => (
          <div className="min-w-0 py-1 font-medium" title={row.original.name}>
            <span className="block truncate">{row.original.name}</span>
          </div>
        ),
      },
      {
        id: "client",
        header: "Cliente",
        meta: { minWidth: 150, exportValue: (row) => row.client.name },
        cell: ({ row }) => <ColorBadge label={row.original.client.name} color={row.original.client.color} className="max-w-full" />,
      },
      ...(showUsers
        ? [
            {
              id: "users",
              header: "Usuários",
              enableSorting: false,
              meta: { minWidth: 180, exportValue: (row: ShareLinkRow) => (row.users ?? []).map((u) => u.name).join(", ") },
              cell: ({ row }: { row: { original: ShareLinkRow } }) => <RecordUsersCell users={row.original.users ?? []} />,
            } satisfies ColumnDef<ShareLinkRow>,
          ]
        : []),
      {
        id: "features",
        header: "Módulos",
        meta: { minWidth: 220, exportValue: (row) => row.features.map((f) => SHARE_FEATURE_LABELS[f as ShareFeature] ?? f).join(", ") },
        cell: ({ row }) => (
          <div className="flex gap-1 py-1">
            {row.original.features.map((feature) => (
              <Badge key={feature} variant="secondary">
                {SHARE_FEATURE_LABELS[feature as ShareFeature] ?? feature}
              </Badge>
            ))}
          </div>
        ),
      },
      {
        accessorKey: "expiresAt",
        header: "Validade",
        meta: {
          minWidth: 170,
          exportValue: (row) => (row.expiresAt ? formatDate(row.expiresAt) : "Para sempre"),
        },
        cell: ({ row }) => (
          <div className="py-1 text-xs">
            <div>{row.original.expiresAt ? formatDate(row.original.expiresAt) : "Para sempre"}</div>
            <div className="text-muted-foreground">{shareDurationLabel(row.original.durationPreset)}</div>
          </div>
        ),
      },
      {
        accessorKey: "lastAccessAt",
        header: "Último acesso",
        meta: { minWidth: 150, exportValue: (row) => (row.lastAccessAt ? formatDate(row.lastAccessAt) : "—") },
        cell: ({ row }) => <span className="text-xs">{row.original.lastAccessAt ? formatDate(row.original.lastAccessAt) : "—"}</span>,
      },
      {
        accessorKey: "accessCount",
        header: "Acessos",
        meta: { width: 90, minWidth: 90, flex: 0, align: "right", exportValue: (row) => row.accessCount },
        cell: ({ row }) => <span className="font-mono-num text-xs">{row.original.accessCount}</span>,
      },
      {
        id: "actions",
        cell: ({ row }) => {
          const link = row.original
          const revoked = link.status === "REVOKED"
          return (
            <EntityActionsCell
              onToggleStatus={canUpdate && !revoked ? () => handleToggleStatus(link.id, link.isActive) : undefined}
              isActive={link.isActive}
              onEdit={canUpdate && !revoked ? () => openForm(link) : undefined}
              extraItems={
                <>
                  {canUpdate && !revoked && (
                    <DropdownMenuItem onClick={() => setRenewDialog({ open: true, link })}>
                      <Clock className="mr-2 h-4 w-4" /> Alterar validade
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setAccessesDialog({ open: true, link })}>
                    <History className="mr-2 h-4 w-4" /> Ver acessos
                  </DropdownMenuItem>
                  {canRevoke && !revoked && (
                    <>
                      <DropdownMenuItem onClick={() => setRotateDialog({ open: true, link })}>
                        <KeyRound className="mr-2 h-4 w-4" /> Gerar novo link
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive" onClick={() => setRevokeDialog({ open: true, link })}>
                        <ShieldOff className="mr-2 h-4 w-4" /> Revogar
                      </DropdownMenuItem>
                    </>
                  )}
                </>
              }
              onDelete={canDelete ? () => setDeleteDialog({ open: true, id: link.id }) : undefined}
            />
          )
        },
      },
    ]
    return cols
  }, [showUsers, canUpdate, canDelete, canRevoke, handleToggleStatus, setDeleteDialog, setEditDialog])

  const filterItems = (options: { value: string; label: string }[]) => [{ value: ALL, label: "Todos" }, ...options]
  const statusItems = filterItems(Object.entries(SHARE_STATUS_LABELS).map(([value, label]) => ({ value, label })))

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() => pushParams({ ...filters, page: 1 })}
      onClear={() => {
        setFilters({ clientId: "", status: "" })
        pushParams({ clientId: undefined, status: undefined, page: 1 })
      }}
    >
      <Field>
        <FieldLabel>Status</FieldLabel>
        <Select items={statusItems} value={filters.status || ALL} onValueChange={(v) => setFilters((f) => ({ ...f, status: !v || v === ALL ? "" : v }))}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statusItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Cliente</FieldLabel>
        <ClientSelect clients={clients} value={filters.clientId} onValueChange={(clientId) => setFilters((f) => ({ ...f, clientId }))} emptyLabel="Todos" />
      </Field>
    </DataTableFilterPanel>
  )

  return (
    <>
      <PageHeader
        title="Links compartilhados"
        description="Dê ao cliente acesso a logs, demandas, checklist, documentações, solicitações e fechamento de horas, sem criar usuário. Cada link tem validade própria e pode ser pausado, renovado ou revogado a qualquer momento."
      />
      <DataTable
        refreshing={isPending}
        columns={columns}
        data={optimisticRows(data)}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar por nome..."
        searchDefaultValue={searchParams.get("search") ?? ""}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        emptyMessage="Nenhum link compartilhado."
        toolbarActions={
          canCreate ? (
            <Button
              onClick={() => {
                setDialogKey((k) => k + 1)
                setEditDialog({ open: true })
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> Novo link
            </Button>
          ) : undefined
        }
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
      />

      <ShareLinkFormDialog
        key={`form-${dialogKey}`}
        open={editDialog.open}
        onOpenChange={(open) => setEditDialog((d) => ({ ...d, open }))}
        link={editDialog.entity}
        clients={clients}
        tbcs={tbcs}
        branches={branches}
        onSaved={refresh}
        onCreated={(result) => setCreated(result)}
      />
      {renewDialog.link && (
        <ShareLinkRenewDialog
          key={`renew-${renewDialog.link.id}`}
          link={renewDialog.link}
          open={renewDialog.open}
          onOpenChange={(open) => setRenewDialog((d) => ({ ...d, open }))}
          onSaved={refresh}
        />
      )}
      {accessesDialog.link && (
        <ShareLinkAccessesDialog
          key={`accesses-${accessesDialog.link.id}`}
          link={accessesDialog.link}
          open={accessesDialog.open}
          onOpenChange={(open) => setAccessesDialog((d) => ({ ...d, open }))}
        />
      )}
      <ShareLinkCreatedDialog result={created} onClose={() => setCreated(null)} />
      <ConfirmDialog
        open={revokeDialog.open}
        onOpenChange={(open) => setRevokeDialog((d) => ({ ...d, open }))}
        title="Revogar link?"
        description="O acesso é encerrado agora, inclusive para quem está com o link aberto, e o link não poderá ser reativado. Para dar acesso de novo, crie outro link."
        confirmLabel="Revogar"
        variant="destructive"
        loading={working}
        onConfirm={handleRevoke}
      />
      <ConfirmDialog
        open={rotateDialog.open}
        onOpenChange={(open) => setRotateDialog((d) => ({ ...d, open }))}
        title="Gerar novo link?"
        description="O endereço atual deixa de funcionar imediatamente, inclusive para quem está com ele aberto. Você receberá o novo endereço para enviar ao cliente."
        confirmLabel="Gerar novo link"
        loading={working}
        onConfirm={handleRotate}
      />
      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir link?"
        description="O link é encerrado e some da lista. O histórico de acessos é mantido por 90 dias."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />
    </>
  )
}
