"use client"

import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DemandExportForm } from "@/components/shared/demand-export-form"
import type { Client } from "@/generated/prisma/client"
import type { BranchOption } from "@/lib/branches"

interface Props {
  clients: Client[]
  branches: BranchOption[]
  years: number[]
  monthsByYear: Record<number, number[]>
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Opened from the demands table's "Processos" menu. */
export function DemandExportDialog({ clients, branches, years, monthsByYear, open, onOpenChange }: Props) {
  return (
    <>
      <Dialog open={open} dirty={false} onOpenChange={onOpenChange}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Exportar Demandas</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DemandExportForm clients={clients} branches={branches} years={years} monthsByYear={monthsByYear} />
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  )
}
