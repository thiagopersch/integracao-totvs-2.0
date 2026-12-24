"use client"

import { useEffect, useState } from "react"
import { getBackupContent } from "@/actions/admin/backups"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { lineDiff } from "@/lib/line-diff"
import { cn } from "@/utils/cn"
import type { BackupListRow } from "@/types/backup"

const label = (version: BackupListRow) => new Date(version.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })

const TONES = { same: ["", ""], changed: ["bg-amber-500/15", "bg-amber-500/15"], added: ["bg-muted", "bg-green-500/15"], removed: ["bg-red-500/15", "bg-muted"] }

/** Two versions of one sentence side by side. `versions` is newest first; `newer` is the one clicked. */
export function CompareBackupVersionsDialog({ versions, newer, onClose }: { versions: BackupListRow[]; newer: BackupListRow | null; onClose: () => void }) {
  return (
    <Dialog open={!!newer} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Comparar versões — {newer?.codeSentence}</DialogTitle>
        </DialogHeader>
        {newer && <Comparison key={newer.id} versions={versions} newer={newer} />}
      </DialogContent>
    </Dialog>
  )
}

function Comparison({ versions, newer }: { versions: BackupListRow[]; newer: BackupListRow }) {
  const ordered = [...versions].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  const previous = ordered[ordered.findIndex((v) => v.id === newer.id) + 1] ?? ordered.find((v) => v.id !== newer.id)
  const [ids, setIds] = useState<[string, string]>([previous?.id ?? newer.id, newer.id])
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    for (const id of ids) {
      getBackupContent(id)
        .then((text) => setTexts((current) => ({ ...current, [id]: text ?? "" })))
        .catch(() => setFailed(true))
    }
  }, [ids])

  const ready = ids.every((id) => id in texts)
  const rows = ready ? lineDiff(texts[ids[0]], texts[ids[1]]) : null
  const changes = rows?.filter((row) => row.type !== "same").length ?? 0

  const picker = (side: 0 | 1) => (
    <select
      aria-label={side === 0 ? "Versão da esquerda" : "Versão da direita"}
      value={ids[side]}
      onChange={(event) => setIds(side === 0 ? [event.target.value, ids[1]] : [ids[0], event.target.value])}
      className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
    >
      {ordered.map((version) => (
        <option key={version.id} value={version.id}>
          {label(version)}
        </option>
      ))}
    </select>
  )

  return (
    <DialogBody className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {picker(0)}
        {picker(1)}
      </div>
      {failed ? (
        <p className="text-sm text-destructive">Não foi possível carregar o conteúdo.</p>
      ) : !ready ? (
        <Skeleton className="h-64 w-full" />
      ) : !rows ? (
        <p className="text-sm text-muted-foreground">As versões são grandes demais para comparar aqui. Use &quot;Visualizar&quot; em cada uma.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{changes === 0 ? "As duas versões têm o mesmo conteúdo." : `${changes} linha(s) com diferença.`}</p>
          <div className="max-h-[55vh] overflow-auto rounded-md border font-mono text-xs">
            {rows.map((row, index) => (
              <div key={index} className="grid grid-cols-2 divide-x">
                {([row.left, row.right] as const).map((cell, side) => (
                  <div key={side} className={cn("flex gap-2 px-2", TONES[row.type][side])}>
                    <span className="w-8 shrink-0 select-none text-right text-muted-foreground">{cell?.line}</span>
                    <span className="min-w-0 whitespace-pre-wrap break-all">{cell?.text}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </DialogBody>
  )
}
