"use client"

import { useEffect, useState } from "react"
import { listShareLinkAccesses } from "@/actions/admin/share-links"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDate } from "@/utils/format"
import { OUTCOME_LABEL, type ShareLinkRow } from "./shared"

type Access = { id: string; outcome: string; userAgent: string | null; createdAt: string }

export function ShareLinkAccessesDialog({
  link,
  open,
  onOpenChange,
}: {
  link: ShareLinkRow
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [accesses, setAccesses] = useState<Access[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void listShareLinkAccesses(link.id).then((result) => {
      if (cancelled) return
      if (result.success) setAccesses(result.data)
      else setError(result.error)
    })
    return () => {
      cancelled = true
    }
  }, [open, link.id])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Acessos — {link.name}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-2">
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : accesses === null ? (
            <>
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </>
          ) : accesses.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nenhum acesso registrado ainda.</p>
          ) : (
            accesses.map((access) => (
              <div key={access.id} className="flex items-start justify-between gap-3 rounded-md border border-border p-2.5">
                <div className="min-w-0 text-xs">
                  <div className="font-medium">{formatDate(access.createdAt)}</div>
                  <div className="truncate text-muted-foreground" title={access.userAgent ?? undefined}>
                    {access.userAgent ?? "Dispositivo desconhecido"}
                  </div>
                </div>
                <Badge variant={access.outcome === "OK" ? "success" : "destructive"}>{OUTCOME_LABEL[access.outcome] ?? access.outcome}</Badge>
              </div>
            ))
          )}
          <p className="pt-2 text-xs text-muted-foreground">Últimos 50 registros, guardados por 90 dias. O endereço do visitante não é gravado.</p>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
