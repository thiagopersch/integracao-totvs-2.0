"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import type { ColumnDef } from "@tanstack/react-table"
import { updateOrganizationClient } from "@/actions/admin/organizations"
import { ColorBadge } from "@/components/shared/color-badge"
import { DataTable } from "@/components/shared/data-table"
import { StatusSwitch } from "@/components/shared/status-switch"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useUrlParams } from "@/hooks/use-url-params"
import { formatDocument, formatPhone } from "@/lib/masks"
import { toast } from "@/lib/toast"
import type { OrganizationClientRow } from "@/services/organization-data.service"
import type { PaginationMeta } from "@/types/common"

const columns: ColumnDef<OrganizationClientRow>[] = [
  { accessorKey: "name", header: "Nome" },
  { accessorKey: "legalName", header: "Razão social", cell: ({ row }) => row.original.legalName || "—" },
  { accessorKey: "document", header: "CPF/CNPJ", cell: ({ row }) => row.original.document || "—" },
  { accessorKey: "email", header: "E-mail", cell: ({ row }) => row.original.email || "—" },
  { accessorKey: "phone", header: "Telefone", cell: ({ row }) => row.original.phone || "—" },
  { accessorKey: "responsible", header: "Responsável", cell: ({ row }) => row.original.responsible || "—" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) =>
      row.original.deleted ? (
        <ColorBadge label="Excluído" color="#ef4444" />
      ) : (
        <ColorBadge label={row.original.status ? "Ativado" : "Desativado"} color={row.original.status ? "#22c55e" : "#6b7280"} />
      ),
  },
]

export function OrganizationClients({ organizationId, data, meta }: { organizationId: string; data: OrganizationClientRow[]; meta: PaginationMeta }) {
  const { searchParams, isPending, pushParams } = useUrlParams()
  const [editing, setEditing] = useState<OrganizationClientRow | null>(null)
  const [field, direction] = (searchParams.get("sort") ?? "name:asc").split(":")

  return (
    <>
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
        searchPlaceholder="Buscar por nome, documento ou e-mail..."
        searchDefaultValue={searchParams.get("search") ?? ""}
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        sort={{ field, direction: direction as "asc" | "desc" }}
        onSortChange={(s) => pushParams({ sort: `${s.field}:${s.direction}`, page: 1 })}
        sortableColumns={["name", "legalName", "document", "email", "responsible", "status"]}
        onRowClick={(row) => (row.deleted ? toast.error("Cliente excluído não pode ser editado") : setEditing(row))}
      />
      <Dialog open={!!editing} onOpenChange={(next) => !next && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar cliente</DialogTitle>
          </DialogHeader>
          {editing && <ClientForm key={editing.id} organizationId={organizationId} client={editing} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

type TextKey = "name" | "legalName" | "document" | "email" | "phone" | "responsible" | "site"

function ClientForm({ organizationId, client, onClose }: { organizationId: string; client: OrganizationClientRow; onClose: () => void }) {
  const router = useRouter()
  const [values, setValues] = useState(client)
  const [saving, setSaving] = useState(false)

  const text = (key: TextKey, label: string, props: React.ComponentProps<typeof Input> = {}, mask?: (value: string) => string) => (
    <Field>
      <FieldLabel htmlFor={`client-${key}`}>{label}</FieldLabel>
      <Input id={`client-${key}`} value={values[key]} onChange={(e) => setValues({ ...values, [key]: mask ? mask(e.target.value) : e.target.value })} {...props} />
    </Field>
  )

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    const { name, legalName, document, email, phone, responsible, site, status } = values
    const result = await updateOrganizationClient(organizationId, client.id, { name, legalName, document, email, phone, responsible, site, status })
      .catch(() => ({ success: false as const, error: "Não foi possível salvar. Verifique a conexão." }))
    setSaving(false)
    if (!result.success) return toast.error(result.error)
    toast.success("Cliente atualizado")
    onClose()
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogBody className="space-y-4">
        <StatusSwitch id="client-status" checked={values.status} onCheckedChange={(status) => setValues({ ...values, status })} />
        {text("name", "Nome", { required: true, minLength: 2 })}
        {text("legalName", "Razão social", { maxLength: 155 })}
        {text("document", "CPF/CNPJ", { maxLength: 18 }, formatDocument)}
        {text("email", "E-mail", { type: "email" })}
        {text("phone", "Telefone", { maxLength: 15 }, formatPhone)}
        {text("responsible", "Responsável", { maxLength: 155 })}
        {text("site", "Site", { type: "url", placeholder: "https://" })}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
