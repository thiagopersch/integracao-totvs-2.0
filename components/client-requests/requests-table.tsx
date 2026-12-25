"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import type { ColumnDef } from "@tanstack/react-table"
import { replyClientRequest, setClientRequestStatus } from "@/actions/client-requests"
import { RequestThread } from "@/components/client-requests/request-thread"
import { ColorBadge } from "@/components/shared/color-badge"
import { DataTable } from "@/components/shared/data-table"
import { LocalDateTime } from "@/components/shared/local-date-time"
import { PageHeader } from "@/components/shared/page-header"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useHasPermission } from "@/hooks/use-permissions"
import { toast } from "@/lib/toast"
import { REQUEST_STATUS_LABELS, type RequestStatus } from "@/schemas/client-request.schema"
import type { RequestView } from "@/services/client-request.service"

type Row = RequestView & { client: { name: string; color: string } }

const STATUS_ITEMS = Object.entries(REQUEST_STATUS_LABELS).map(([value, label]) => ({ value, label }))
const FILTER_ITEMS = [{ value: "all", label: "Todas as situações" }, ...STATUS_ITEMS]

function StatusSelect({ id, items, value, onChange, disabled }: { id?: string; items: { value: string; label: string }[]; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v)} disabled={disabled}>
      <SelectTrigger id={id} className="w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function RequestsTable({ data }: { data: Row[] }) {
  const router = useRouter()
  const canUpdate = useHasPermission("client_requests", "update")
  const [status, setStatus] = useState("all")
  const [search, setSearch] = useState("")
  const [openId, setOpenId] = useState<string | null>(null)
  const [reply, setReply] = useState("")
  const [pending, startTransition] = useTransition()
  // Read from `data` so the dialog follows each refresh.
  const open = data.find((row) => row.id === openId)

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase()
    return data.filter(
      (row) => (status === "all" || row.status === status) && (!term || `${row.title} ${row.authorName} ${row.client.name}`.toLowerCase().includes(term))
    )
  }, [data, status, search])

  const columns: ColumnDef<Row>[] = useMemo(
    () => [
      { accessorKey: "createdAt", header: "Aberta em", cell: ({ row }) => <LocalDateTime value={row.original.createdAt} /> },
      {
        id: "client",
        accessorFn: (row) => row.client.name,
        header: "Cliente",
        cell: ({ row }) => <ColorBadge label={row.original.client.name} color={row.original.client.color} solid className="max-w-full" />,
      },
      { accessorKey: "title", header: "Assunto", cell: ({ row }) => <TruncatedText text={row.original.title} /> },
      { accessorKey: "authorName", header: "Quem pediu", cell: ({ row }) => <TruncatedText text={row.original.authorName} /> },
      { accessorKey: "status", header: "Situação", cell: ({ row }) => REQUEST_STATUS_LABELS[row.original.status as RequestStatus] ?? row.original.status },
      {
        id: "open",
        header: "",
        cell: ({ row }) => (
          <Button variant="outline" size="sm" onClick={() => setOpenId(row.original.id)}>
            Abrir
          </Button>
        ),
      },
    ],
    []
  )

  function run(action: () => Promise<{ success: boolean; error?: string }>, done: () => void) {
    startTransition(async () => {
      const result = await action()
      if (!result.success) return void toast.error(result.error ?? "Erro ao salvar")
      done()
      router.refresh()
    })
  }

  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Solicitações" description="Pedidos abertos pelos clientes nos links compartilhados" />
      <div>
        <DataTable
          columns={columns}
          data={rows}
          searchPlaceholder="Buscar por assunto, pessoa ou cliente..."
          searchDefaultValue={search}
          onSearch={setSearch}
          toolbarActions={<StatusSelect items={FILTER_ITEMS} value={status} onChange={setStatus} />}
          sortableColumns={["createdAt", "client", "title", "authorName", "status"]}
        />
      </div>

      <Dialog
        open={!!open}
        dirty={reply.trim().length > 0}
        onOpenChange={(next) => {
          if (next) return
          setOpenId(null)
          setReply("")
        }}
      >
        <DialogContent size="lg">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle className="break-words">{open.title}</DialogTitle>
              </DialogHeader>
              <DialogBody className="space-y-4">
                <Field>
                  <FieldLabel htmlFor="request-status">Situação</FieldLabel>
                  <StatusSelect
                    id="request-status"
                    items={STATUS_ITEMS}
                    value={open.status}
                    disabled={!canUpdate || pending}
                    onChange={(value) => run(() => setClientRequestStatus(open.id, value), () => toast.success("Situação atualizada"))}
                  />
                </Field>
                <RequestThread request={open} />
                {canUpdate && (
                  <Field>
                    <FieldLabel htmlFor="request-reply">Resposta (o cliente lê)</FieldLabel>
                    <Textarea id="request-reply" rows={3} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} />
                  </Field>
                )}
              </DialogBody>
              {canUpdate && (
                <DialogFooter>
                  <Button disabled={pending || reply.trim().length < 2} onClick={() => run(() => replyClientRequest({ requestId: open.id, body: reply }), () => setReply(""))}>
                    Responder
                  </Button>
                </DialogFooter>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
