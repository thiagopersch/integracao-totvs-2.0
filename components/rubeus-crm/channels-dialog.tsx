"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, Eye, History, KeyRound, Pencil, Plus, Power, Trash2 } from "lucide-react"
import {
  deleteRubeusCrmChannel,
  getRubeusCrmChannelAccesses,
  getRubeusCrmChannelBranches,
  getRubeusCrmChannels,
  setRubeusCrmChannelActive,
} from "@/actions/admin/rubeus-crm-channels"
import { ColorBadge } from "@/components/shared/color-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useHasPermission } from "@/hooks/use-permissions"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import { ChannelFormDialog } from "./channel-form-dialog"
import { ChannelRevealDialog } from "./channel-reveal-dialog"
import { ACCESS_ACTION_LABELS, type ChannelRow } from "./channel-types"

type SortField = "name" | "origem" | "isActive" | "createdAt" | "updatedAt" | "branchId"
type BranchOption = { id: string; name: string; code: string | null; crms: { id: string; name: string }[] }
type Access = { id: string; userName: string; action: string; ip: string | null; createdAt: Date }

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId: string
  clientName: string
}

function SortHead({ field, label, sort, onSort }: { field: SortField; label: string; sort: { field: SortField; direction: "asc" | "desc" }; onSort: (f: SortField) => void }) {
  const Icon = sort.field !== field ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown
  return (
    <TableHead>
      <button type="button" className="inline-flex items-center gap-1 font-medium" onClick={() => onSort(field)}>
        {label} <Icon className="h-3 w-3 opacity-60" />
      </button>
    </TableHead>
  )
}

/** Canais/API Rubeus of one client: token + origem of its CRM. The token only shows as a mask. */
export function ChannelsDialog({ open, onOpenChange, clientId, clientName }: Props) {
  const canCreate = useHasPermission("rubeus_crm_channels", "create")
  const canUpdate = useHasPermission("rubeus_crm_channels", "update")
  const canDelete = useHasPermission("rubeus_crm_channels", "delete")
  const canReveal = useHasPermission("rubeus_crm_channels", "reveal")

  const [rows, setRows] = useState<ChannelRow[] | null>(null)
  const [branches, setBranches] = useState<BranchOption[]>([])
  const [branchFilter, setBranchFilter] = useState("")
  const [sort, setSort] = useState<{ field: SortField; direction: "asc" | "desc" }>({ field: "name", direction: "asc" })
  const [pending, startTransition] = useTransition()
  const [form, setForm] = useState<{ open: boolean; key: number; channel?: ChannelRow }>({ open: false, key: 0 })
  const [reveal, setReveal] = useState<{ key: number; channel: ChannelRow } | null>(null)
  const [toDelete, setToDelete] = useState<ChannelRow | null>(null)
  const [accesses, setAccesses] = useState<Access[] | null>(null)
  const [accessFor, setAccessFor] = useState<ChannelRow | null>(null)

  const load = useCallback(
    (next = sort, branch = branchFilter) => {
      startTransition(async () => {
        const result = await getRubeusCrmChannels(clientId, { page: 1, pageSize: 100, sort: next, filters: branch ? { branchId: branch } : {} })
        setRows(result.data)
      })
    },
    [clientId, sort, branchFilter]
  )

  useEffect(() => {
    if (open) {
      load()
      void getRubeusCrmChannelBranches(clientId).then((r) => setBranches(r.branches))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function onSort(field: SortField) {
    const next = { field, direction: sort.field === field && sort.direction === "asc" ? ("desc" as const) : ("asc" as const) }
    setSort(next)
    load(next)
  }

  async function loadAccesses(channel: ChannelRow) {
    setAccessFor(channel)
    setAccesses(null)
    const result = await getRubeusCrmChannelAccesses(channel.id, { page: 1, pageSize: 100 })
    setAccesses(result.data)
  }

  async function toggle(channel: ChannelRow) {
    const result = await setRubeusCrmChannelActive(channel.id, !channel.isActive)
    if (!result.success) toast.error(result.error)
    load()
  }

  async function remove(channel: ChannelRow) {
    const result = await deleteRubeusCrmChannel(channel.id)
    setToDelete(null)
    if (result.success) toast.success("Canal excluído")
    else toast.error(result.error)
    load()
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange} dirty={false}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4" /> Canais/API Rubeus — {clientName}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Tabs defaultValue="channels" onValueChange={(v) => v === "channels" && setAccessFor(null)}>
              <TabsList>
                <TabsTrigger value="channels">Canais</TabsTrigger>
                <TabsTrigger value="history" disabled={!accessFor && !rows?.length} onClick={() => !accessFor && rows?.[0] && void loadAccesses(rows[0])}>
                  Histórico de acesso
                </TabsTrigger>
              </TabsList>

              <TabsContent value="channels" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">O token é criptografado e só aparece mascarado. Para vê-lo é preciso confirmar sua senha.</p>
                  {canCreate && (
                    <Button onClick={() => setForm((f) => ({ open: true, key: f.key + 1 }))}>
                      <Plus className="mr-2 h-4 w-4" /> Novo canal
                    </Button>
                  )}
                </div>
                {branches.length > 0 && (
                  <Field className="max-w-xs">
                    <FieldLabel>Filial</FieldLabel>
                    <Select
                      items={[{ value: "all", label: "Todas as filiais" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]}
                      value={branchFilter || "all"}
                      onValueChange={(v) => {
                        const next = !v || v === "all" ? "" : v
                        setBranchFilter(next)
                        load(sort, next)
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas as filiais</SelectItem>
                        {branches.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                {rows === null ? (
                  <div className="space-y-2">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                ) : (
                  <div className={pending ? "opacity-60 transition-opacity" : "transition-opacity"}>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <SortHead field="name" label="Nome" sort={sort} onSort={onSort} />
                          {branches.length > 0 && <SortHead field="branchId" label="Filial" sort={sort} onSort={onSort} />}
                          <SortHead field="origem" label="Origem" sort={sort} onSort={onSort} />
                          <TableHead>Token</TableHead>
                          <SortHead field="isActive" label="Status" sort={sort} onSort={onSort} />
                          <SortHead field="createdAt" label="Criado" sort={sort} onSort={onSort} />
                          <SortHead field="updatedAt" label="Alterado" sort={sort} onSort={onSort} />
                          <TableHead className="w-0" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center text-muted-foreground">
                              Nenhum canal cadastrado para este cliente.
                            </TableCell>
                          </TableRow>
                        )}
                        {rows.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell className="font-medium">{c.name}</TableCell>
                            {branches.length > 0 && <TableCell>{[c.branchName, c.crmName].filter(Boolean).join(" · ") || "—"}</TableCell>}
                            <TableCell>{c.origem}</TableCell>
                            <TableCell className="font-mono text-xs">{c.tokenMask}</TableCell>
                            <TableCell>
                              <ColorBadge label={c.isActive ? "Ativo" : "Inativo"} color={c.isActive ? "#22c55e" : "#6b7280"} />
                            </TableCell>
                            <TableCell className="text-xs">
                              {formatDate(c.createdAt)}
                              <div className="text-muted-foreground">{c.createdByName ?? "—"}</div>
                            </TableCell>
                            <TableCell className="text-xs">
                              {c.updatedByName ? (
                                <>
                                  {formatDate(c.updatedAt)}
                                  <div className="text-muted-foreground">{c.updatedByName}</div>
                                </>
                              ) : (
                                "—"
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                {canReveal && (
                                  <Button size="icon" variant="ghost" aria-label="Ver token" onClick={() => setReveal((r) => ({ key: (r?.key ?? 0) + 1, channel: c }))}>
                                    <Eye className="h-4 w-4" />
                                  </Button>
                                )}
                                <Button size="icon" variant="ghost" aria-label="Histórico de acesso" onClick={() => void loadAccesses(c)}>
                                  <History className="h-4 w-4" />
                                </Button>
                                {canUpdate && (
                                  <>
                                    <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setForm((f) => ({ open: true, key: f.key + 1, channel: c }))}>
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button size="icon" variant="ghost" aria-label={c.isActive ? "Inativar" : "Ativar"} onClick={() => void toggle(c)}>
                                      <Power className="h-4 w-4" />
                                    </Button>
                                  </>
                                )}
                                {canDelete && (
                                  <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => setToDelete(c)}>
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="history" className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Histórico de <b>{accessFor?.name ?? "—"}</b>: criação, alterações e cada pedido para ver o token.
                </p>
                {accesses === null ? (
                  <Skeleton className="h-9 w-full" />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data e hora</TableHead>
                        <TableHead>Usuário</TableHead>
                        <TableHead>Ação</TableHead>
                        <TableHead>IP</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {accesses.map((a) => (
                        <TableRow key={a.id}>
                          <TableCell>{formatDate(a.createdAt)}</TableCell>
                          <TableCell>{a.userName}</TableCell>
                          <TableCell>{ACCESS_ACTION_LABELS[a.action] ?? a.action}</TableCell>
                          <TableCell className="font-mono text-xs">{a.ip ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TabsContent>
            </Tabs>
          </DialogBody>
        </DialogContent>
      </Dialog>

      {form.open && (
        <ChannelFormDialog
          key={`form-${form.key}`}
          open
          onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))}
          clientId={clientId}
          branches={branches}
          channel={form.channel}
          onSaved={() => load()}
        />
      )}
      {reveal && <ChannelRevealDialog key={`reveal-${reveal.key}`} open onOpenChange={(o) => !o && setReveal(null)} channel={reveal.channel} />}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Excluir canal?"
        description="O token salvo é desativado e o canal deixa de ser usado nas consultas. O histórico de acesso é mantido."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => toDelete && void remove(toDelete)}
      />
    </>
  )
}
