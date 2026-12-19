"use client"

import { useState } from "react"
import { Loader2, RefreshCw } from "lucide-react"
import { toast } from "@/lib/toast"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { runSheetSyncNow } from "@/actions/demand-sheet-syncs"
import { resolveReportPeriod } from "@/lib/report-period"
import { MONTHS, monthTabTitle } from "@/lib/sheet-timesheet"
import type { SheetSyncRow } from "./shared"

const MONTH_ITEMS = MONTHS.map((label, index) => ({ value: String(index + 1), label }))

/** The month the sync fills on its own ("Mês atual" / "Mês anterior"), as the dialog's starting point. */
function defaultReference(period: string) {
  const { gte } = resolveReportPeriod(period === "previousMonth" ? "previousMonth" : "currentMonth")
  return { year: gte.getUTCFullYear(), month: gte.getUTCMonth() + 1 }
}

interface Props {
  sync: SheetSyncRow
  /** Years with demands (plus the current one). */
  years: number[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called after a run, successful or not: both change the row's status columns. */
  onFinished: () => void
}

/** "Atualizar agora": picks the reference month whose tab is filled with that month's demands. */
export function SheetSyncRunDialog({ sync, years, open, onOpenChange, onFinished }: Props) {
  const [reference, setReference] = useState(() => defaultReference(sync.period))
  const [running, setRunning] = useState(false)

  const yearItems = [...new Set([...years, reference.year])]
    .sort((a, b) => b - a)
    .map((y) => ({ value: String(y), label: String(y) }))
  const tabTitle = monthTabTitle(reference)

  async function handleRun() {
    setRunning(true)
    try {
      const result = await runSheetSyncNow(sync.id, reference)
      if (result.success) {
        toast.success(result.message)
        onOpenChange(false)
      } else toast.error(result.message)
      onFinished()
    } catch {
      toast.error("Não foi possível atualizar a planilha")
    } finally {
      setRunning(false)
    }
  }

  return (
    // The run keeps going on the server, so the dialog stays until it reports back.
    <Dialog open={open} dirty={false} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4" /> Atualizar planilha
          </DialogTitle>
          <DialogDescription>{sync.name}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel>Mês de referência</FieldLabel>
              <Select
                items={MONTH_ITEMS}
                value={String(reference.month)}
                onValueChange={(v) => v && setReference((r) => ({ ...r, month: Number(v) }))}
                disabled={running}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Ano de referência</FieldLabel>
              <Select
                items={yearItems}
                value={String(reference.year)}
                onValueChange={(v) => v && setReference((r) => ({ ...r, year: Number(v) }))}
                disabled={running}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {yearItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">
            Atualiza a aba do mês (ex.: <strong className="text-foreground">{tabTitle}</strong>) e a cria, copiando
            outro mês, se ela não existir. As linhas de demandas da aba são substituídas pelas demandas lançadas no
            sistema nesse mês.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={running}>
            Cancelar
          </Button>
          <Button onClick={handleRun} disabled={running}>
            {running && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {running ? "Atualizando…" : "Atualizar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
