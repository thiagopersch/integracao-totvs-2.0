"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import type { ColumnDef } from "@tanstack/react-table"
import { checkFormMonitor, deleteFormMonitor, saveFormMonitor } from "@/actions/form-monitor"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/lib/toast"

type Monitor = {
  id: string
  name: string
  url: string
  expectedText: string | null
  intervalMinutes: number
  enabled: boolean
  failures: number
  lastError: string | null
  lastCheckedAt: Date | null
}

type Draft = { id?: string; name: string; url: string; expectedText: string; intervalMinutes: number; enabled: boolean }

const EMPTY: Draft = { name: "", url: "", expectedText: "", intervalMinutes: 60, enabled: true }

const situation = (m: Monitor) => (!m.enabled ? "Pausado" : !m.lastCheckedAt ? "Aguardando" : m.failures ? (m.lastError ?? "Com problema") : "Normal")

export function FormMonitorTable({ monitors }: { monitors: Monitor[] }) {
  const router = useRouter()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [initial, setInitial] = useState("")
  const [removing, setRemoving] = useState<Monitor | null>(null)
  const [busy, setBusy] = useState(false)

  function open(next: Draft) {
    setDraft(next)
    setInitial(JSON.stringify(next))
  }

  async function run(action: () => Promise<{ success: boolean; error?: string }>, ok: string, done?: () => void) {
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (!result.success) toast.error(result.error ?? "Erro")
    else {
      toast.success(ok)
      done?.()
    }
    router.refresh()
  }

  const asDraft = (m: Monitor): Draft => ({ id: m.id, name: m.name, url: m.url, expectedText: m.expectedText ?? "", intervalMinutes: m.intervalMinutes, enabled: m.enabled })

  const columns: ColumnDef<Monitor>[] = [
    { accessorKey: "name", header: "Nome", meta: { flex: 2, minWidth: 180 } },
    { accessorKey: "url", header: "Endereço", meta: { flex: 3, minWidth: 220 }, cell: ({ row }) => <TruncatedText text={row.original.url} /> },
    { id: "situation", header: "Situação", accessorFn: situation, meta: { flex: 2, minWidth: 180 }, cell: ({ row }) => <TruncatedText text={situation(row.original)} /> },
    {
      accessorKey: "lastCheckedAt",
      header: "Última verificação",
      meta: { width: 170, exportValue: (m: Monitor) => (m.lastCheckedAt ? new Date(m.lastCheckedAt).toLocaleString("pt-BR") : "") },
      cell: ({ row }) => (row.original.lastCheckedAt ? new Date(row.original.lastCheckedAt).toLocaleString("pt-BR") : "—"),
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      meta: { width: 330 },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => checkFormMonitor(row.original.id), "A página respondeu normalmente")}>
            Verificar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => open(asDraft(row.original))}>
            Editar
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => saveFormMonitor({ ...asDraft(row.original), enabled: !row.original.enabled }), "Monitor atualizado")}>
            {row.original.enabled ? "Pausar" : "Ativar"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRemoving(row.original)}>
            Excluir
          </Button>
        </div>
      ),
    },
  ]

  const field = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => current && { ...current, [key]: value })

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PageHeader title="Monitor de fichas" description="Verifica se a página pública da ficha responde. Nada é preenchido nem enviado." />
      <DataTable
        columns={columns}
        data={monitors}
        pageSize={25}
        emptyMessage="Nenhuma ficha monitorada."
        toolbarActions={<Button onClick={() => open(EMPTY)}>Nova ficha</Button>}
      />

      <Dialog open={!!draft} dirty={!!draft && JSON.stringify(draft) !== initial} onOpenChange={(value) => !value && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Editar ficha" : "Nova ficha"}</DialogTitle>
            <DialogDescription>Os administradores são avisados depois de duas falhas seguidas.</DialogDescription>
          </DialogHeader>
          {draft && (
            <DialogBody className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="monitor-name">Nome</Label>
                <Input id="monitor-name" value={draft.name} onChange={(e) => field("name", e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="monitor-url">Endereço da página pública</Label>
                <Input id="monitor-url" value={draft.url} onChange={(e) => field("url", e.target.value)} placeholder="https://" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="monitor-text">Texto que precisa aparecer no código da página (opcional)</Label>
                <Input id="monitor-text" value={draft.expectedText} onChange={(e) => field("expectedText", e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="monitor-interval">Verificar a cada (minutos)</Label>
                <Input id="monitor-interval" type="number" min={15} max={1440} value={draft.intervalMinutes} onChange={(e) => field("intervalMinutes", Number(e.target.value))} />
              </div>
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={draft.enabled} onCheckedChange={(v) => field("enabled", v === true)} /> Ativo
              </Label>
            </DialogBody>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={busy}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => draft && run(() => saveFormMonitor(draft), "Ficha salva", () => setDraft(null))}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(value) => !value && setRemoving(null)}
        title="Excluir ficha monitorada"
        description={`Deixar de verificar "${removing?.name}"?`}
        confirmLabel="Excluir"
        variant="destructive"
        loading={busy}
        onConfirm={() => removing && run(() => deleteFormMonitor(removing.id), "Ficha excluída", () => setRemoving(null))}
      />
    </div>
  )
}
