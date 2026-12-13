/** Checks of "Testes automatizados": list by status and the spreadsheet. */
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Muted, Row, SectionTitle } from "@/components/ui"
import { shareBase64 } from "@/lib/files"
import { spacing } from "@/theme/theme"

export type CheckStatus = "pending" | "running" | "success" | "failed" | "skipped"
export type Check = {
  id: string
  label?: string
  title?: string
  status: CheckStatus
  durationMs?: number
  message?: string
  error?: string
  warnings?: string[]
  resultValue?: string
  resultReason?: string
  ruleCheck?: { passed: boolean }
  etapaIndex?: number
  passoIndex?: number
  etapaNome?: string
  passoNome?: string
  kind?: string
}

const STATUS: Record<CheckStatus, { label: string; color: string }> = {
  success: { label: "Sucesso", color: "#22c55e" },
  failed: { label: "Falha", color: "#ef4444" },
  pending: { label: "Pendente", color: "#64748b" },
  running: { label: "Executando", color: "#2563eb" },
  skipped: { label: "Ignorado", color: "#f59e0b" },
}

export function CheckList({ checks, title }: { checks: Check[]; title: string }) {
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const count = (status: CheckStatus) => checks.filter((c) => c.status === status).length
  const rules = checks.filter((c) => c.ruleCheck)

  const exportXlsx = async () => {
    setExporting(true)
    try {
      const file = await rpcWithTimeout<{ name: string; base64: string }>(120_000, "rubeus.ficha.export", checks, title)
      await shareBase64(file.base64, file.name)
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <Card>
        <Row wrap gap={spacing.sm}>
          {(Object.keys(STATUS) as CheckStatus[])
            .filter((s) => count(s) > 0)
            .map((s) => (
              <Badge key={s} label={`${STATUS[s].label}: ${count(s)}`} color={STATUS[s].color} />
            ))}
        </Row>
        {rules.length ? (
          <Muted>
            Regras conferidas: {rules.filter((c) => c.ruleCheck!.passed).length} ok, {rules.filter((c) => !c.ruleCheck!.passed).length} com falha
          </Muted>
        ) : null}
        <Button title="Exportar .xlsx" variant="secondary" compact loading={exporting} onPress={() => void exportXlsx()} />
      </Card>
      {checks.map((c) => (
        <Card key={c.id}>
          <Row wrap gap={spacing.sm}>
            <Badge label={STATUS[c.status]?.label ?? c.status} color={STATUS[c.status]?.color ?? "#64748b"} />
            {c.etapaNome ? <Muted>{[c.etapaNome, c.passoNome].filter(Boolean).join(" · ")}</Muted> : null}
          </Row>
          <SectionTitle>{c.label ?? c.title ?? c.id}</SectionTitle>
          {[c.message, c.resultValue && `Valor: ${c.resultValue}`, c.resultReason, c.error, c.durationMs != null && `${c.durationMs} ms`]
            .filter(Boolean)
            .map((text, i) => (
              <Muted key={i}>{text as string}</Muted>
            ))}
          {c.warnings?.length ? <Muted>Avisos: {c.warnings.join(" · ")}</Muted> : null}
        </Card>
      ))}
    </>
  )
}
