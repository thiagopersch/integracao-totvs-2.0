/** Occurrences of "Buscar elementos": filters, component detail and exports. */
import * as Clipboard from "expo-clipboard"
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Muted, Row, SectionTitle, TextField } from "@/components/ui"
import { shareBase64, shareText } from "@/lib/files"
import { spacing } from "@/theme/theme"

import type { Hit } from "./search"

export type ComponentDetail = {
  nome: string
  tipo: string
  flags: { label: string; ativo: boolean }[]
  mensagemErro?: string
  consulta?: { titulo?: string; codigo: string; descricao?: string }
  grupos: { ordem: number; titulo: string; ativa: boolean; plano: string; acoes: { titulo: string; tipoAcao: string; descricao?: string }[] }[]
}
type Exported = { name: string; text?: string; base64?: string }

const PAGE = 30

export function HitList({
  hits,
  term,
  loadDetail,
}: {
  hits: Hit[]
  term: string
  /** Absent when reopened from the history (no session to ask Rubeus). */
  loadDetail?: (componentId: number) => Promise<ComponentDetail>
}) {
  const toast = useToast()
  const [use, setUse] = useState("")
  const [hidden, setHidden] = useState("")
  const [text, setText] = useState("")
  const [shown, setShown] = useState(PAGE)
  const [busy, setBusy] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [details, setDetails] = useState<Record<number, ComponentDetail | string>>({})

  const options = (values: string[]) => [...new Set(values)].sort().map((v) => ({ id: v, name: v }))
  const filter = text.trim().toLowerCase()
  const visible = hits.filter(
    (h) =>
      (!use || h.tipoUso === use) &&
      (!hidden || h.oculto === hidden) &&
      (!filter || Object.values(h).join(" ").toLowerCase().includes(filter))
  )

  const exportAs = async (format: "xlsx" | "md" | "text", copy?: boolean) => {
    setBusy(`${format}${copy ? "-copy" : ""}`)
    try {
      const file = await rpcWithTimeout<Exported>(120_000, "rubeus.search.export", format, visible, term)
      if (copy) {
        await Clipboard.setStringAsync(file.text ?? "")
        toast(`${visible.length} ocorrência(s) copiada(s)`)
      } else if (file.base64) await shareBase64(file.base64, file.name)
      else await shareText(file.text ?? "", file.name)
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(null)
    }
  }

  const toggle = async (hit: Hit) => {
    if (open === hit.id) return setOpen(null)
    setOpen(hit.id)
    const id = hit.componentId!
    if (details[id] && typeof details[id] !== "string") return
    try {
      const detail = await loadDetail!(id)
      setDetails((d) => ({ ...d, [id]: detail }))
    } catch (e) {
      setDetails((d) => ({ ...d, [id]: errorMessage(e) }))
    }
  }

  const renderDetail = (id: number) => {
    const d = details[id]
    if (!d) return <Muted>Carregando o componente…</Muted>
    if (typeof d === "string") return <Muted>{d}</Muted>
    return (
      <>
        <Muted>
          {d.nome} · {d.tipo}
          {d.flags.filter((f) => f.ativo).length ? `\n${d.flags.filter((f) => f.ativo).map((f) => f.label).join(", ")}` : ""}
          {d.mensagemErro ? `\nMensagem de erro: ${d.mensagemErro}` : ""}
          {d.consulta ? `\nConsulta: ${[d.consulta.codigo, d.consulta.titulo].filter(Boolean).join(" - ")}` : ""}
        </Muted>
        {d.grupos.map((g) => (
          <Muted key={`${g.plano}-${g.ordem}-${g.titulo}`}>
            {g.titulo} ({g.plano} plano{g.ativa ? "" : ", inativo"})
            {g.acoes.map((a, i) => `\n${i + 1}. ${a.titulo} — ${a.tipoAcao}${a.descricao ? `: ${a.descricao}` : ""}`).join("")}
          </Muted>
        ))}
      </>
    )
  }

  return (
    <>
      <Card>
        <SectionTitle>
          {visible.length} de {hits.length} ocorrência(s)
        </SectionTitle>
        <PickerField
          label="Tipo de uso"
          clearable
          placeholder="Todos"
          options={options(hits.map((h) => h.tipoUso))}
          value={use ? [use] : []}
          onChange={(v) => {
            setUse(v[0] ?? "")
            setShown(PAGE)
          }}
        />
        <PickerField
          label="Oculto"
          clearable
          placeholder="Todos"
          options={options(hits.map((h) => h.oculto))}
          value={hidden ? [hidden] : []}
          onChange={(v) => {
            setHidden(v[0] ?? "")
            setShown(PAGE)
          }}
        />
        <TextField label="Filtrar nos resultados" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} />
        <Row wrap gap={spacing.sm}>
          <Button title=".xlsx" variant="secondary" compact loading={busy === "xlsx"} disabled={!!busy || !visible.length} onPress={() => void exportAs("xlsx")} />
          <Button title=".md" variant="secondary" compact loading={busy === "md"} disabled={!!busy || !visible.length} onPress={() => void exportAs("md")} />
          <Button title="Copiar Markdown" variant="ghost" compact loading={busy === "md-copy"} disabled={!!busy || !visible.length} onPress={() => void exportAs("md", true)} />
          <Button title="Copiar texto" variant="ghost" compact loading={busy === "text-copy"} disabled={!!busy || !visible.length} onPress={() => void exportAs("text", true)} />
        </Row>
      </Card>
      {visible.slice(0, shown).map((h) => (
        <Card key={h.id}>
          <Row wrap gap={spacing.sm}>
            <Badge label={h.tipoUso} color="#1fa7a6" />
            {h.oculto === "Sim" || h.oculto === "Condicional" ? (
              <Badge label={`Oculto: ${h.oculto}`} color={h.oculto === "Sim" ? "#ef4444" : "#f59e0b"} />
            ) : null}
          </Row>
          <SectionTitle>{[h.componente, h.nomeComponente].filter(Boolean).join(" | ")}</SectionTitle>
          <Muted>
            {[h.portal, h.processo, h.etapa, h.passo, h.feedback, h.pagina, h.popup, h.caminho].filter((v) => v && v !== "—").join(" › ")}
          </Muted>
          <Muted>{[h.categoria, h.detalheUso, h.motivoOculto].filter(Boolean).join(" · ")}</Muted>
          {h.componentId && loadDetail ? (
            <>
              <Button title={open === h.id ? "Fechar componente" : "Ver componente"} variant="ghost" compact onPress={() => void toggle(h)} />
              {open === h.id ? renderDetail(h.componentId) : null}
            </>
          ) : null}
        </Card>
      ))}
      {visible.length > shown ? <Button title="Mostrar mais" variant="ghost" onPress={() => setShown((n) => n + PAGE)} /> : null}
    </>
  )
}
