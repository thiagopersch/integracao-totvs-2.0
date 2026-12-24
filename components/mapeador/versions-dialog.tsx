"use client"

import { useEffect, useState } from "react"
import { listMapeadorVersoes, restoreMapeadorVersao } from "@/actions/mapeador"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/lib/toast"

type Versions = Awaited<ReturnType<typeof listMapeadorVersoes>>

function VersionList({ projetoId }: { projetoId: string }) {
  const [versions, setVersions] = useState<Versions | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listMapeadorVersoes(projetoId)
      .then(setVersions)
      .catch(() => toast.error("Não foi possível carregar o histórico"))
  }, [projetoId])

  async function restore() {
    if (!chosen) return
    setBusy(true)
    const result = await restoreMapeadorVersao(projetoId, chosen)
    if (!result.success) {
      setBusy(false)
      return void toast.error(result.error ?? "Erro ao restaurar")
    }
    // The editor keeps the project in memory: a full reload shows the restored one.
    window.location.reload()
  }

  if (!versions) return <Skeleton className="h-24 w-full" />
  if (versions.length === 0) return <p className="text-sm text-muted-foreground">Ainda não há versões. Elas são guardadas quando o projeto é alterado.</p>
  return (
    <ul className="space-y-2">
      {versions.map((version) => (
        <li key={version.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3 text-sm">
          <span className="min-w-0 break-words">
            {new Date(version.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {version.author} · {version.steps} etapa(s)
          </span>
          <Button size="sm" variant="outline" onClick={() => setChosen(version.id)}>
            Restaurar
          </Button>
        </li>
      ))}
      <ConfirmDialog
        open={!!chosen}
        onOpenChange={(open) => !open && setChosen(null)}
        title="Restaurar versão"
        description="O projeto volta ao que era nesse momento. A versão atual é guardada antes."
        confirmLabel="Restaurar"
        onConfirm={restore}
        loading={busy}
      />
    </ul>
  )
}

export function VersionsDialog({ projetoId, open, onOpenChange }: { projetoId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Histórico de versões</DialogTitle>
          <DialogDescription>Cópia do projeto antes das alterações, no máximo uma a cada 10 minutos.</DialogDescription>
        </DialogHeader>
        <DialogBody>{open && <VersionList projetoId={projetoId} />}</DialogBody>
      </DialogContent>
    </Dialog>
  )
}
