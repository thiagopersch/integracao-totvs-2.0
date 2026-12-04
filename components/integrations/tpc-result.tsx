"use client"

import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { CodeEditor } from "@/components/shared/code-editor"
import { CollapsibleCardHeader } from "@/components/shared/collapsible-card-header"
import type { TpcLevel, TpcResult as TpcResultData } from "@/lib/tpc/types"

const LEVELS: Record<TpcLevel, { label: string; variant: "destructive" | "outline" | "success" }> = {
  erro: { label: "Erro", variant: "destructive" },
  atencao: { label: "Atenção", variant: "outline" },
  ok: { label: "OK", variant: "success" },
}

function JsonCard({ id, title, value }: { id: string; title: string; value: unknown }) {
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <CollapsibleCardHeader title={title} open={open} onToggle={() => setOpen((o) => !o)} controlsId={id} />
      {open && (
        <CardContent id={id}>
          <CodeEditor value={JSON.stringify(value, null, 2)} language="json" readOnly minHeight="240px" />
        </CardContent>
      )}
    </Card>
  )
}

export function TpcResult({ result }: { result: TpcResultData }) {
  const [open, setOpen] = useState(true)
  const count = (level: TpcLevel) => result.findings.filter((f) => f.level === level).length

  return (
    <div className="space-y-4">
      <Card>
        <CollapsibleCardHeader
          title="Validações"
          open={open}
          onToggle={() => setOpen((o) => !o)}
          controlsId="tpc-findings"
          aside={
            <>
              {result.loginStatus !== undefined && <Badge variant="outline">Login HTTP {result.loginStatus}</Badge>}
              {result.consultaStatus !== undefined && (
                <Badge variant="outline">Consulta HTTP {result.consultaStatus}</Badge>
              )}
              <Badge variant={count("erro") ? "destructive" : "outline"}>{count("erro")} erro(s)</Badge>
              <Badge variant="outline">{count("atencao")} atenção</Badge>
              <Badge variant="success">{count("ok")} OK</Badge>
            </>
          }
        />
        <CardContent id="tpc-findings" hidden={!open} className="space-y-4">
          {result.error && (
            <div role="alert" className="space-y-1 text-sm">
              <p className="font-medium text-destructive break-words">{result.error}</p>
              {result.hint && <p className="text-muted-foreground">{result.hint}</p>}
              {!result.success && (
                <p className="text-muted-foreground">
                  Sem os dados de pagamento, só os campos da ficha foram validados.
                </p>
              )}
            </div>
          )}
          <ul className="divide-y">
            {result.findings.map((f, i) => (
              <li
                key={`${f.field}-${i}`}
                className="flex flex-col gap-1 py-2 text-sm md:flex-row md:items-start md:gap-3"
              >
                <span className="md:w-20 md:shrink-0">
                  <Badge variant={LEVELS[f.level].variant}>{LEVELS[f.level].label}</Badge>
                </span>
                <span className="font-medium md:w-64 md:shrink-0">{f.field}</span>
                <span className="min-w-0 break-words text-muted-foreground">{f.message}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {result.consultaView !== undefined && (
        <JsonCard id="tpc-consulta" title="Dados de pagamento (JSON sanitizado)" value={result.consultaView} />
      )}
      {result.loginView !== undefined && (
        <JsonCard id="tpc-login" title="Login (JSON sanitizado)" value={result.loginView} />
      )}
      {result.preview && (
        <JsonCard id="tpc-preview" title="Prévia do corpo do pagamento (não é enviado)" value={result.preview} />
      )}
    </div>
  )
}
