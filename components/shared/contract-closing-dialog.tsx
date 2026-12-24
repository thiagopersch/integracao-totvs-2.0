"use client"

import { useState } from "react"
import { FileDown, ReceiptText } from "lucide-react"
import { getContractClosing } from "@/actions/contracts"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { closingTotal, type ClosingRow } from "@/lib/contract-closing"
import { formatHours } from "@/lib/contract-usage"
import { toast } from "@/lib/toast"
import { formatCurrency } from "@/utils/format"

export function ContractClosingDialog({ month, monthLabel }: { month: { year: number; month: number }; monthLabel: string }) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getContractClosing>> | null>(null)
  const [open, setOpen] = useState(false)

  async function change(next: boolean) {
    setOpen(next)
    if (!next) return
    setRows(null)
    try {
      setRows(await getContractClosing(month.year, month.month))
    } catch (error) {
      toast.error((error as Error).message)
      setOpen(false)
    }
  }

  async function download(row: ClosingRow) {
    const { downloadClosingPdf } = await import("@/lib/closing-pdf")
    downloadClosingPdf(row, monthLabel)
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger render={<Button variant="outline"><ReceiptText className="h-4 w-4 mr-2" /> Fechamento do mês</Button>} />
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Fechamento de {monthLabel}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          {!rows ? (
            <Skeleton className="h-64 w-full" />
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum contrato vigente neste mês.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Cliente</th>
                    <th className="px-3 text-right font-medium">Disponíveis</th>
                    <th className="px-3 text-right font-medium">Utilizadas</th>
                    <th className="px-3 text-right font-medium">Excedentes</th>
                    <th className="px-3 text-right font-medium">Total</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const total = closingTotal(row)
                    return (
                      <tr key={row.clientId} className="border-b last:border-0">
                        <td className="py-2 pr-3">
                          {row.clientName}
                          {row.decision && (
                            <span className={`block max-w-64 break-words text-xs ${row.decision.approved ? "text-muted-foreground" : "text-destructive"}`}>
                              {row.decision.approved ? "Aprovado" : "Contestado"} por {row.decision.authorName}
                              {row.decision.note ? `: ${row.decision.note}` : ""}
                            </span>
                          )}
                        </td>
                        <td className="px-3 text-right tabular-nums">{formatHours(row.availableHours)}</td>
                        <td className="px-3 text-right tabular-nums">{formatHours(row.usedHours)}</td>
                        <td className={`px-3 text-right tabular-nums ${row.excessHours > 0 ? "text-destructive" : ""}`}>{formatHours(row.excessHours)}</td>
                        <td className="px-3 text-right tabular-nums">
                          {total == null ? <span title="Cadastre o valor da hora excedente no contrato">A combinar</span> : formatCurrency(total)}
                        </td>
                        <td className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => download(row)}>
                            <FileDown className="h-4 w-4 mr-2" /> PDF
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
