"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Chip from "@mui/material/Chip"
import FormControlLabel from "@mui/material/FormControlLabel"
import IconButton from "@mui/material/IconButton"
import Switch from "@mui/material/Switch"
import TextField from "@mui/material/TextField"
import { Pause, Pencil, Play, RefreshCw, Trash2 } from "lucide-react"
import type { ColumnDef } from "@tanstack/react-table"
import { checkFormMonitor, deleteFormMonitor, saveFormMonitor } from "@/actions/form-monitor"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { TruncatedText } from "@/components/shared/truncated-text"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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
    { id: "situation", header: "Situação", accessorFn: situation, meta: { flex: 2, minWidth: 180 }, cell: ({ row }) => {
      const m = row.original
      const color = !m.enabled ? "default" : !m.lastCheckedAt ? "info" : m.failures ? "error" : "success"
      return <Chip size="small" variant="outlined" color={color} label={situation(m)} title={situation(m)} />
    } },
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
      meta: { width: 180 },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <WithTooltip label="Verificar agora" disabledSafe>
            <IconButton size="small" aria-label="Verificar agora" disabled={busy} onClick={() => run(() => checkFormMonitor(row.original.id), "A página respondeu normalmente")}>
              <RefreshCw className="size-4" />
            </IconButton>
          </WithTooltip>
          <WithTooltip label="Editar" disabledSafe>
            <IconButton size="small" aria-label="Editar" onClick={() => open(asDraft(row.original))}>
              <Pencil className="size-4" />
            </IconButton>
          </WithTooltip>
          <WithTooltip label={row.original.enabled ? "Pausar" : "Ativar"} disabledSafe>
            <IconButton
              size="small"
              aria-label={row.original.enabled ? "Pausar" : "Ativar"}
              disabled={busy}
              onClick={() => run(() => saveFormMonitor({ ...asDraft(row.original), enabled: !row.original.enabled }), "Monitor atualizado")}
            >
              {row.original.enabled ? <Pause className="size-4" /> : <Play className="size-4" />}
            </IconButton>
          </WithTooltip>
          <WithTooltip label="Excluir" disabledSafe>
            <IconButton size="small" aria-label="Excluir" onClick={() => setRemoving(row.original)}>
              <Trash2 className="size-4" />
            </IconButton>
          </WithTooltip>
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
            <DialogBody className="space-y-4 pt-2">
              <TextField fullWidth size="small" label="Nome" value={draft.name} onChange={(e) => field("name", e.target.value)} />
              <TextField fullWidth size="small" label="Endereço da página pública" placeholder="https://" value={draft.url} onChange={(e) => field("url", e.target.value)} />
              <TextField
                fullWidth
                size="small"
                label="Texto que precisa aparecer na página"
                helperText="Opcional. Procurado no código da página."
                value={draft.expectedText}
                onChange={(e) => field("expectedText", e.target.value)}
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Verificar a cada (minutos)"
                slotProps={{ htmlInput: { min: 15, max: 1440 } }}
                value={draft.intervalMinutes}
                onChange={(e) => field("intervalMinutes", Number(e.target.value))}
              />
              <FormControlLabel control={<Switch checked={draft.enabled} onChange={(_e, checked) => field("enabled", checked)} />} label="Ativo" />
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
