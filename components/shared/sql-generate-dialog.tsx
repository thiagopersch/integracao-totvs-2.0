"use client"

import { useState } from "react"
import { Copy, Loader2, X } from "lucide-react"
import { generateSql } from "@/actions/sql-generate"
import { searchDictionaryTables } from "@/actions/totvs-dictionary"
import { TotvsDictionaryTableSelect } from "@/components/shared/totvs-dictionary-table-select"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"

type Generated = { sql: string; notes: string; truncated: boolean }

export function SqlGenerateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [question, setQuestion] = useState("")
  const [tables, setTables] = useState<string[]>([])
  const [generated, setGenerated] = useState<Generated | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    const result = await generateSql({ question, tables })
    setBusy(false)
    if (!result.success) return void toast.error(result.error)
    setGenerated(result)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} dirty={!!question.trim()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Gerar SQL a partir de uma pergunta</DialogTitle>
          <DialogDescription>
            A IA configurada recebe a pergunta e as colunas das tabelas escolhidas. Não escreva dados pessoais. A consulta não é executada.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="sql-table">Tabelas (até 6)</Label>
            <TotvsDictionaryTableSelect
              id="sql-table"
              value=""
              onChange={(table) => table && setTables((current) => (current.includes(table) || current.length >= 6 ? current : [...current, table]))}
              searchTables={searchDictionaryTables}
            />
            <div className="flex flex-wrap gap-2">
              {tables.map((table) => (
                <Button key={table} type="button" size="sm" variant="outline" onClick={() => setTables((current) => current.filter((t) => t !== table))}>
                  {table} <X className="size-3" />
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sql-question">Pergunta</Label>
            <Textarea id="sql-question" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ex.: alunos matriculados no período letivo informado, com nome e RA" />
          </div>
          {generated && (
            <div className="space-y-2">
              <pre className="max-h-64 overflow-auto rounded-lg bg-muted p-3 text-xs">{generated.sql}</pre>
              {generated.notes && <p className="text-sm text-muted-foreground">{generated.notes}</p>}
              {generated.truncated && <p className="text-sm text-muted-foreground">Só parte das colunas foi enviada: escolha menos tabelas.</p>}
              <p className="text-sm text-muted-foreground">Revise antes de usar.</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => navigator.clipboard.writeText(generated.sql).then(() => toast.success("SQL copiado"))}
              >
                <Copy className="size-4" /> Copiar
              </Button>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Fechar
          </Button>
          <Button onClick={run} disabled={busy || tables.length === 0 || question.trim().length < 10}>
            {busy && <Loader2 className="size-4 animate-spin" />} Gerar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
