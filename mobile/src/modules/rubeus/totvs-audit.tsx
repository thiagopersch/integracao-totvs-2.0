/** "Integração TOTVS dos campos" (web totvs-field-audit): every field of the environment. */
import { useEffect, useRef, useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { apiStream } from "@/api/stream"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Banner, Button, Card, Muted, Row, SectionTitle, TextField } from "@/components/ui"
import { shareBase64 } from "@/lib/files"
import { spacing } from "@/theme/theme"

import { cookieReady, parseCookie } from "./portal"

type AuditRow = {
  id: number
  nome: string
  tipo: string
  tabelaPs?: string
  tabela?: string
  campo?: string
  nomeAlternativo?: string
  status: "Configurado" | "Incompleto" | "Não configurado"
  faltando: string[]
}
type Event =
  | { type: "progress"; label: string; done: number; total: number }
  | { type: "rows"; rows: AuditRow[] }
  | { type: "warning"; messages: string[] }
  | { type: "done" }
  | { type: "error"; error: string }

const STATUSES = ["Configurado", "Incompleto", "Não configurado"] as const
const COLORS = { Configurado: "#22c55e", Incompleto: "#f59e0b", "Não configurado": "#ef4444" }
const PAGE = 40

export function TotvsAudit({ cookie }: { cookie: string }) {
  const toast = useToast()
  const [rows, setRows] = useState<AuditRow[] | null>(null)
  const [phase, setPhase] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [text, setText] = useState("")
  const [shown, setShown] = useState(PAGE)
  const [exporting, setExporting] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const run = async () => {
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setError(null)
    setWarnings([])
    setRows(null)
    setPhase("Iniciando a leitura")
    const collected: AuditRow[] = []
    const found: string[] = []
    let finished = false
    try {
      await apiStream<Event>(
        "/stream/ps-field-totvs-audit",
        parseCookie(cookie),
        (event) => {
          if (event.type === "progress") setPhase(`${event.label} (${event.done}/${event.total})`)
          else if (event.type === "rows") collected.push(...event.rows)
          else if (event.type === "warning") found.push(...event.messages)
          else if (event.type === "done") finished = true
          else if (event.type === "error") setError(event.error)
        },
        current.signal
      )
      collected.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      setRows(collected)
      setWarnings(found)
      if (!finished) setError((e) => e ?? "A leitura foi interrompida.")
    } catch (e) {
      if (!current.signal.aborted) setError(errorMessage(e))
    } finally {
      if (controller.current === current) setPhase(null)
    }
  }

  const term = text.trim().toLowerCase()
  const visible = (rows ?? []).filter(
    (r) =>
      (!status || r.status === status) &&
      (!term || [r.nome, r.tipo, r.tabela, r.campo, r.nomeAlternativo, r.id].join(" ").toLowerCase().includes(term))
  )

  const exportXlsx = async () => {
    setExporting(true)
    try {
      const file = await rpcWithTimeout<{ name: string; base64: string }>(120_000, "rubeus.search.exportAudit", visible)
      await shareBase64(file.base64, file.name)
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <Button
        title="Ler a integração dos campos"
        icon="search-outline"
        loading={phase !== null}
        disabled={phase !== null || !cookieReady(cookie)}
        onPress={() => void run()}
      />
      {phase ? <Muted>{phase}</Muted> : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {warnings.length ? <Banner tone="warning" message={warnings.join("\n")} /> : null}
      {rows ? (
        <>
          <Card>
            <Row wrap gap={spacing.sm}>
              {STATUSES.map((s) => (
                <Badge key={s} label={`${s}: ${rows.filter((r) => r.status === s).length}`} color={COLORS[s]} />
              ))}
            </Row>
            <PickerField
              label="Status"
              clearable
              placeholder="Todos"
              options={STATUSES.map((s) => ({ id: s, name: s, color: COLORS[s] }))}
              value={status ? [status] : []}
              onChange={(v) => {
                setStatus(v[0] ?? "")
                setShown(PAGE)
              }}
            />
            <TextField label="Filtrar" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} />
            <Muted>{visible.length} campo(s)</Muted>
            <Button title="Exportar .xlsx" variant="secondary" compact loading={exporting} disabled={!visible.length} onPress={() => void exportXlsx()} />
          </Card>
          {visible.slice(0, shown).map((r) => (
            <Card key={r.id}>
              <Row wrap gap={spacing.sm}>
                <Badge label={r.status} color={COLORS[r.status]} />
                <Muted>
                  {r.tipo} · ID {r.id}
                </Muted>
              </Row>
              <SectionTitle>{r.nome}</SectionTitle>
              <Muted>
                {[r.tabelaPs, r.tabela && `Tabela: ${r.tabela}`, r.campo && `Campo: ${r.campo}`, r.nomeAlternativo && `Nome alternativo: ${r.nomeAlternativo}`]
                  .filter(Boolean)
                  .join(" · ") || "Sem mapeamento"}
              </Muted>
              {r.faltando.length ? <Muted>Falta: {r.faltando.join(", ")}</Muted> : null}
            </Card>
          ))}
          {visible.length > shown ? <Button title="Mostrar mais" variant="ghost" onPress={() => setShown((n) => n + PAGE)} /> : null}
        </>
      ) : null}
    </>
  )
}
