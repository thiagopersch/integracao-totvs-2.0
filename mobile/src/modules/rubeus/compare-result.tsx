/** Checklist of a comparison (web ps-compare/compare-result): counts, filters, marks and spreadsheet. */
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Banner, Button, Card, Muted, Row, SectionTitle, SkeletonList, SwitchRow } from "@/components/ui"
import { shareBase64 } from "@/lib/files"
import { spacing } from "@/theme/theme"

type Status = "diferente" | "so_a" | "so_b" | "igual"
type ChecklistRow = {
  id: string
  status: Status
  tipo: string
  caminho: string
  elemento: string
  propriedade: string
  valorA: string
  valorB: string
}
type Checklist = { rows: ChecklistRow[]; summary: Record<Status, number>; labels: Record<Status, string> }
export type CompareData = { a: { idPs: string; processo: string; portal: string }; b: { idPs: string; processo: string; portal: string } }

const STATUSES: Status[] = ["diferente", "so_a", "so_b", "igual"]
const COLORS: Record<Status, string> = { diferente: "#f59e0b", so_a: "#3b82f6", so_b: "#a855f7", igual: "#22c55e" }
const PAGE = 40

export function CompareResultView({ result, id }: { result: CompareData; id: number }) {
  const toast = useToast()
  // `id` identifies the run: the result itself is too big for a query key.
  const data = useQuery({
    queryKey: ["rubeus-checklist", id],
    queryFn: () => rpcWithTimeout<Checklist>(120_000, "rubeus.compare.checklist", result),
    staleTime: Infinity,
    gcTime: 0,
  })
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [showEqual, setShowEqual] = useState(false)
  const [status, setStatus] = useState("")
  const [tipo, setTipo] = useState("")
  const [shown, setShown] = useState(PAGE)
  const [exporting, setExporting] = useState(false)

  if (data.isPending) return <SkeletonList />
  if (!data.data) return <Banner tone="error" message={errorMessage(data.error)} />

  const { rows, summary, labels } = data.data
  const tipos = [...new Set(rows.map((r) => r.tipo))].sort((a, b) => a.localeCompare(b, "pt-BR"))
  const visible = rows.filter(
    (r) =>
      (showEqual || status === "igual" || r.status !== "igual") &&
      (!status || r.status === status) &&
      (!tipo || r.tipo === tipo)
  )
  const pending = rows.filter((r) => r.status !== "igual")
  const done = pending.filter((r) => checked.has(r.id)).length

  const exportXlsx = async () => {
    setExporting(true)
    try {
      const file = await rpcWithTimeout<{ name: string; base64: string }>(120_000, "rubeus.compare.export", result, [...checked])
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
        <SectionTitle>Resultado</SectionTitle>
        <Muted>
          A: {result.a.processo} ({result.a.portal}){"\n"}B: {result.b.processo} ({result.b.portal})
        </Muted>
        <Row wrap gap={spacing.sm}>
          {STATUSES.map((s) => (
            <Badge key={s} label={`${labels[s]}: ${summary[s]}`} color={COLORS[s]} />
          ))}
        </Row>
        <Muted>
          {done} de {pending.length} itens ajustados
        </Muted>
        <Button title="Exportar .xlsx" variant="secondary" compact loading={exporting} disabled={!rows.length} onPress={() => void exportXlsx()} />
      </Card>
      <Card>
        <PickerField
          label="Status"
          clearable
          placeholder="Todos"
          options={STATUSES.map((s) => ({ id: s, name: labels[s], color: COLORS[s] }))}
          value={status ? [status] : []}
          onChange={(v) => {
            setStatus(v[0] ?? "")
            setShown(PAGE)
          }}
        />
        <PickerField
          label="Tipo"
          clearable
          placeholder="Todos"
          options={tipos.map((t) => ({ id: t, name: t }))}
          value={tipo ? [tipo] : []}
          onChange={(v) => {
            setTipo(v[0] ?? "")
            setShown(PAGE)
          }}
        />
        <SwitchRow label="Mostrar itens iguais" value={showEqual} onChange={setShowEqual} />
        <Muted>{visible.length} item(ns)</Muted>
      </Card>
      {visible.slice(0, shown).map((r) => (
        <Card key={r.id}>
          <Row wrap gap={spacing.sm}>
            <Badge label={labels[r.status]} color={COLORS[r.status]} />
            <Muted>{r.tipo}</Muted>
          </Row>
          <SectionTitle>{[r.elemento, r.propriedade].filter(Boolean).join(" · ")}</SectionTitle>
          <Muted>{r.caminho}</Muted>
          {r.status !== "igual" ? (
            <>
              <Muted>A: {r.valorA || "—"}</Muted>
              <Muted>B: {r.valorB || "—"}</Muted>
              <SwitchRow
                label="Ajustado"
                value={checked.has(r.id)}
                onChange={(v) =>
                  setChecked((current) => {
                    const next = new Set(current)
                    if (v) next.add(r.id)
                    else next.delete(r.id)
                    return next
                  })
                }
              />
            </>
          ) : null}
        </Card>
      ))}
      {visible.length > shown ? (
        <Button title="Mostrar mais" variant="ghost" onPress={() => setShown((n) => n + PAGE)} />
      ) : null}
    </>
  )
}
