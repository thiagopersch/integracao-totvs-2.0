"use client"

import { useEffect, useState } from "react"
import { compareSentenceOnTbc, listPublishTargets, publishSentence } from "@/actions/sentence-publish"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { lineDiff } from "@/lib/line-diff"
import { toast } from "@/lib/toast"
import { cn } from "@/utils/cn"

type Sentence = { id: string; code: string; name: string; codColigada: string | null; codSystem: string | null }
type Target = Awaited<ReturnType<typeof listPublishTargets>>[number]
type Result = Awaited<ReturnType<typeof compareSentenceOnTbc>>

const LABELS = { same: "Igual", different: "Diferente", missing: "Não encontrada (ou sem permissão de leitura)", error: "Falha na leitura" }

function Changes({ before, after }: { before: string; after: string }) {
  const rows = lineDiff(before, after)
  if (!rows) return <p className="text-xs text-muted-foreground">Grande demais para mostrar a diferença.</p>
  return (
    <div className="max-h-48 overflow-auto rounded-md bg-background p-2 font-mono text-xs">
      {rows
        .filter((row) => row.type !== "same")
        .map((row, index) => (
          <div key={index}>
            {row.left && <div className="whitespace-pre-wrap break-all bg-red-500/15">- {row.left.line}: {row.left.text}</div>}
            {row.right && <div className="whitespace-pre-wrap break-all bg-green-500/15">+ {row.right.line}: {row.right.text}</div>}
          </div>
        ))}
    </div>
  )
}

function Publisher({ sentence, onClose }: { sentence: Sentence; onClose: () => void }) {
  const [targets, setTargets] = useState<Target[] | null>(null)
  const [codColigada, setCodColigada] = useState(sentence.codColigada ?? "")
  const [codSystem, setCodSystem] = useState(sentence.codSystem ?? "")
  const [chosen, setChosen] = useState<string[]>([])
  const [results, setResults] = useState<Record<string, Result>>({})
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const key = { sentenceId: sentence.id, codColigada, codSystem }

  useEffect(() => {
    listPublishTargets()
      .then(setTargets)
      .catch(() => toast.error("Não foi possível carregar os TBCs"))
  }, [])

  // Only what was read and is not already equal can be published.
  const publishable = chosen.filter((id) => results[id]?.status === "different" || results[id]?.status === "missing")

  async function compare() {
    setBusy(true)
    for (const id of chosen) {
      const result = await compareSentenceOnTbc(key, id)
      setResults((current) => ({ ...current, [id]: result }))
    }
    setBusy(false)
  }

  async function publish() {
    setBusy(true)
    try {
      const { results: done, simulated } = await publishSentence(key, publishable)
      for (const item of done) if (!item.ok) toast.error(`${item.name}: ${item.error}`)
      const ok = done.filter((item) => item.ok).length
      if (ok) toast.success(simulated ? `Simulação: nada foi gravado no RM (${ok} TBC)` : `Publicada em ${ok} TBC(s)`)
      setResults({})
    } catch (error) {
      toast.error((error as Error).message)
    }
    setBusy(false)
    setConfirming(false)
  }

  return (
    <>
      <DialogBody className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="publish-coligada">Coligada</Label>
            <Input id="publish-coligada" value={codColigada} disabled={busy} onChange={(e) => (setCodColigada(e.target.value), setResults({}))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="publish-system">Sistema</Label>
            <Input id="publish-system" value={codSystem} disabled={busy} onChange={(e) => (setCodSystem(e.target.value), setResults({}))} />
          </div>
        </div>
        {!targets ? (
          <Skeleton className="h-24 w-full" />
        ) : targets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum TBC ativo disponível.</p>
        ) : (
          <ul className="space-y-2">
            {targets.map((tbc) => {
              const result = results[tbc.id]
              return (
                <li key={tbc.id} className="space-y-2 rounded-lg bg-muted p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="flex items-center gap-2 font-normal">
                      <Checkbox
                        checked={chosen.includes(tbc.id)}
                        disabled={busy}
                        onCheckedChange={(v) => setChosen((ids) => (v ? [...ids, tbc.id] : ids.filter((id) => id !== tbc.id)))}
                      />
                      {tbc.client} — {tbc.name}
                    </Label>
                    {result && <span className={cn(result.status === "error" && "text-destructive")}>{LABELS[result.status]}</span>}
                  </div>
                  {result?.status === "error" && <p className="text-xs text-destructive">{result.error}</p>}
                  {result?.status === "different" && <Changes before={result.remote} after={result.local} />}
                </li>
              )
            })}
          </ul>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Fechar
        </Button>
        <Button variant="outline" onClick={compare} disabled={busy || chosen.length === 0 || chosen.length > 20 || !codColigada || !codSystem}>
          Comparar
        </Button>
        <Button onClick={() => setConfirming(true)} disabled={busy || publishable.length === 0}>
          Publicar em {publishable.length} TBC(s)
        </Button>
      </DialogFooter>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Gravar no RM"
        description={`A sentença ${sentence.code} será gravada em: ${targets?.filter((t) => publishable.includes(t.id)).map((t) => `${t.client} — ${t.name}`).join("; ")}. O conteúdo anterior fica no log de auditoria.`}
        confirmLabel="Publicar"
        variant="destructive"
        loading={busy}
        onConfirm={publish}
      />
    </>
  )
}

export function PublishSentenceDialog({ sentence, onClose }: { sentence: Sentence | null; onClose: () => void }) {
  return (
    <Dialog open={!!sentence} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Publicar nos TBCs — {sentence?.code}</DialogTitle>
          <DialogDescription>Compare primeiro: só é publicado onde o conteúdo for diferente ou não existir.</DialogDescription>
        </DialogHeader>
        {sentence && <Publisher key={sentence.id} sentence={sentence} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}
