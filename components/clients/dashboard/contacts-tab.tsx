"use client"

import { useCallback, useEffect, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { deleteClientContact, listClientContacts, saveClientContact } from "@/actions/client-registry"
import { InsightsError } from "@/components/dashboard/insights/insight-parts"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { StatCardsSkeleton } from "@/components/shared/skeletons"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CONTACT_ROLES, type ContactInput } from "@/lib/client-contacts"
import { toast } from "@/lib/toast"
import type { TabProps } from "@/components/clients/dashboard/tabs"

type Data = Awaited<ReturnType<typeof listClientContacts>>
type Contact = Data["contacts"][number]

const EMPTY: ContactInput = { name: "", role: "TI", email: "", phone: "", notes: "" }
const toForm = (c: Contact): ContactInput => ({
  name: c.name,
  role: c.role as ContactInput["role"],
  email: c.email ?? "",
  phone: c.phone ?? "",
  notes: c.notes ?? "",
})

function ContactDialog({ clientId, contact, onClose, onSaved }: { clientId: string; contact: Contact | null; onClose: () => void; onSaved: () => void }) {
  const [initial] = useState(() => (contact ? toForm(contact) : EMPTY))
  const [form, setForm] = useState(initial)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof ContactInput) => (value: string) => setForm((current) => ({ ...current, [key]: value }))
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const result = await saveClientContact(clientId, form, contact?.id)
      if (!result.success) return void toast.error(result.error)
      toast.success("Contato salvo")
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open dirty={dirty} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{contact ? "Editar contato" : "Novo contato"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save}>
          <DialogBody className="grid gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="contact-name">Nome</FieldLabel>
              <Input id="contact-name" value={form.name} maxLength={150} required onChange={(e) => set("name")(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Papel</FieldLabel>
              <Select items={CONTACT_ROLES.map((r) => ({ value: r, label: r }))} value={form.role} onValueChange={(v) => set("role")(v ?? "Outro")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONTACT_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="contact-email">E-mail</FieldLabel>
              <Input id="contact-email" type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="contact-phone">Telefone</FieldLabel>
              <Input id="contact-phone" type="tel" value={form.phone} maxLength={40} onChange={(e) => set("phone")(e.target.value)} />
            </Field>
            <Field className="md:col-span-2">
              <FieldLabel htmlFor="contact-notes">Observações</FieldLabel>
              <Textarea id="contact-notes" value={form.notes} maxLength={1000} rows={2} onChange={(e) => set("notes")(e.target.value)} />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ContactsTab({ clientId }: TabProps) {
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<{ contact: Contact | null } | null>(null)
  const [removing, setRemoving] = useState<Contact | null>(null)

  const load = useCallback(() => {
    listClientContacts(clientId)
      .then(setData)
      .catch(() => setFailed(true))
  }, [clientId])
  useEffect(load, [load])

  if (failed) return <InsightsError />
  if (!data) return <StatCardsSkeleton count={2} />

  async function remove(contact: Contact) {
    setRemoving(null)
    const result = await deleteClientContact(clientId, contact.id)
    if (!result.success) return void toast.error(result.error)
    toast.success("Contato excluído")
    load()
  }

  const columns: ColumnDef<Contact>[] = [
    { accessorKey: "name", header: "Nome", meta: { minWidth: 180, flex: 1 } },
    { accessorKey: "role", header: "Papel" },
    {
      accessorKey: "email",
      header: "E-mail",
      meta: { minWidth: 220 },
      cell: ({ row }) => (row.original.email ? <a className="underline" href={`mailto:${row.original.email}`}>{row.original.email}</a> : "-"),
    },
    { accessorKey: "phone", header: "Telefone", cell: ({ row }) => row.original.phone ?? "-" },
    { accessorKey: "notes", header: "Observações", meta: { minWidth: 220 }, cell: ({ row }) => row.original.notes ?? "-" },
    ...(data.canWrite
      ? [
          {
            id: "actions",
            cell: ({ row }) => (
              <span className="flex gap-1">
                <Button variant="ghost" size="sm" aria-label={`Editar ${row.original.name}`} onClick={() => setEditing({ contact: row.original })}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Excluir ${row.original.name}`} onClick={() => setRemoving(row.original)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </span>
            ),
          } satisfies ColumnDef<Contact>,
        ]
      : []),
  ]

  return (
    <>
      <DataTable
        columns={columns}
        data={data.contacts}
        searchPlaceholder="Buscar contato..."
        emptyMessage="Nenhum contato cadastrado."
        toolbarActions={
          data.canWrite ? (
            <Button onClick={() => setEditing({ contact: null })}>
              <Plus className="mr-2 h-4 w-4" /> Novo contato
            </Button>
          ) : undefined
        }
      />
      {editing && (
        <ContactDialog
          clientId={clientId}
          contact={editing.contact}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            load()
          }}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Excluir contato?"
        description={`${removing?.name ?? ""} deixa de aparecer no cliente.`}
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => removing && void remove(removing)}
      />
    </>
  )
}
