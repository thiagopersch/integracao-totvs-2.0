/** Block editor of the e-mail templates: the web's drag-and-drop canvas as an ordered list. */
import { useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Button, Card, Muted, Row, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { pickFile } from "@/lib/files"
import { spacing } from "@/theme/theme"

export type Block = {
  id: string
  type: "text" | "image" | "row" | "column" | "container" | "table" | "button" | "divider"
  name?: string
  props: Record<string, unknown>
  children?: Block[]
}

const TYPE_LABELS: Record<Block["type"], string> = {
  text: "Texto",
  image: "Imagem",
  row: "Linha",
  column: "Coluna",
  container: "Contêiner",
  table: "Tabela",
  button: "Botão",
  divider: "Divisor",
}
const LEAF = ["text", "image", "table", "button", "divider"] as const

type Field = [key: string, label: string, kind: "text" | "long" | "number" | "switch" | "align"]
const FIELDS: Record<Block["type"], Field[]> = {
  text: [["html", "Texto (aceita HTML e {{variáveis}})", "long"]],
  image: [
    ["src", "Endereço da imagem", "text"],
    ["alt", "Texto alternativo", "text"],
    ["width", "Largura", "number"],
    ["align", "Alinhamento", "align"],
    ["borderRadius", "Arredondamento", "number"],
    ["href", "Link ao clicar", "text"],
  ],
  button: [
    ["label", "Texto do botão", "text"],
    ["href", "Link", "text"],
    ["bgColor", "Cor de fundo", "text"],
    ["textColor", "Cor do texto", "text"],
    ["radius", "Arredondamento", "number"],
    ["paddingY", "Espaço vertical", "number"],
    ["paddingX", "Espaço horizontal", "number"],
    ["align", "Alinhamento", "align"],
  ],
  divider: [
    ["color", "Cor", "text"],
    ["thickness", "Espessura", "number"],
    ["marginY", "Margem vertical", "number"],
  ],
  table: [
    ["hasHeader", "Primeira linha é cabeçalho", "switch"],
    ["fontSize", "Tamanho da fonte", "number"],
    ["headerBgColor", "Cor do cabeçalho", "text"],
    ["borderColor", "Cor da borda", "text"],
    ["wrapCells", "Quebrar texto nas células", "switch"],
  ],
  row: [
    ["paddingY", "Espaço vertical", "number"],
    ["paddingX", "Espaço horizontal", "number"],
    ["backgroundColor", "Cor de fundo", "text"],
    ["visibleIf", "Mostrar somente se (variável)", "text"],
  ],
  column: [["widthPercent", "Largura (%)", "number"]],
  container: [
    ["marginY", "Margem vertical", "number"],
    ["marginX", "Margem horizontal", "number"],
    ["paddingY", "Espaço vertical", "number"],
    ["paddingX", "Espaço horizontal", "number"],
    ["backgroundColor", "Cor de fundo", "text"],
    ["borderColor", "Cor da borda", "text"],
    ["borderRadius", "Arredondamento", "number"],
    ["visibleIf", "Mostrar somente se (variável)", "text"],
    ["repeatPerClient", "Repetir para cada cliente", "switch"],
  ],
}

function CellEditor({ cells, onChange }: { cells: string[][]; onChange: (cells: string[][]) => void }) {
  const columns = cells[0]?.length ?? 0
  return (
    <View style={{ gap: spacing.sm }}>
      {cells.map((row, r) => (
        <View key={r} style={{ gap: spacing.sm }}>
          <Muted>Linha {r + 1}</Muted>
          {row.map((cell, c) => (
            <TextField
              key={c}
              label={`Coluna ${c + 1}`}
              value={cell}
              onChangeText={(v) => onChange(cells.map((x, i) => (i === r ? x.map((y, j) => (j === c ? v : y)) : x)))}
            />
          ))}
          <Button title="Remover linha" compact variant="ghost" disabled={cells.length < 2} onPress={() => onChange(cells.filter((_, i) => i !== r))} />
        </View>
      ))}
      <Row gap={spacing.sm} wrap>
        <Button title="+ linha" compact variant="secondary" onPress={() => onChange([...cells, Array.from({ length: columns || 2 }, () => "")])} />
        <Button title="+ coluna" compact variant="secondary" onPress={() => onChange(cells.map((row) => [...row, ""]))} />
        <Button title="− coluna" compact variant="ghost" disabled={columns < 2} onPress={() => onChange(cells.map((row) => row.slice(0, -1)))} />
      </Row>
    </View>
  )
}

/** `root` is the whole tree: the server names new blocks after the ones that already exist. */
export function BlockList({ blocks, onChange, root, nested }: { blocks: Block[]; onChange: (blocks: Block[]) => void; root: Block[]; nested?: boolean }) {
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)

  const add = async (type: string) => {
    try {
      const block = await rpc<Block>("messageTemplates.newBlock", type, root)
      onChange([...blocks, block])
      setOpen(block.id)
    } catch (e) {
      toast(errorMessage(e), "error")
    }
  }
  const replace = (index: number, block: Block) => onChange(blocks.map((b, i) => (i === index ? block : b)))
  const move = (index: number, by: number) => {
    const next = [...blocks]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    onChange(next)
  }
  const upload = async (index: number, block: Block) => {
    try {
      const file = await pickFile(["image/png", "image/jpeg", "image/webp", "image/gif"], 2 * 1024 * 1024)
      if (!file) return
      const res = await rpcWithTimeout<{ url: string }>(60_000, "messageTemplates.uploadImage", file)
      replace(index, { ...block, props: { ...block.props, src: res.url } })
    } catch (e) {
      toast(errorMessage(e), "error")
    }
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {blocks.map((block, index) => (
        <Card key={block.id}>
          <SectionTitle>
            {TYPE_LABELS[block.type]}
            {block.name ? ` · ${block.name}` : ""}
          </SectionTitle>
          <Row gap={spacing.sm} wrap>
            <Button title={open === block.id ? "Fechar" : "Editar"} compact variant="secondary" onPress={() => setOpen(open === block.id ? null : block.id)} />
            {block.type !== "column" ? (
              <>
                <Button title="↑" compact variant="ghost" disabled={index === 0} onPress={() => move(index, -1)} />
                <Button title="↓" compact variant="ghost" disabled={index === blocks.length - 1} onPress={() => move(index, 1)} />
                <Button title="Remover" compact variant="ghost" onPress={() => onChange(blocks.filter((_, i) => i !== index))} />
              </>
            ) : null}
          </Row>
          {open === block.id ? (
            <>
              {FIELDS[block.type].map(([key, label, kind]) => {
                const value = block.props[key]
                const set = (next: unknown) => replace(index, { ...block, props: { ...block.props, [key]: next } })
                if (kind === "switch") return <SwitchRow key={key} label={label} value={value === true} onChange={set} />
                if (kind === "align") {
                  return (
                    <PickerField
                      key={key}
                      label={label}
                      options={[{ id: "left", name: "Esquerda" }, { id: "center", name: "Centro" }, { id: "right", name: "Direita" }]}
                      value={[String(value ?? "center")]}
                      onChange={(v) => set(v[0])}
                    />
                  )
                }
                return (
                  <TextField
                    key={key}
                    label={label}
                    value={value == null ? "" : String(value)}
                    multiline={kind === "long"}
                    autoCapitalize={kind === "long" ? "sentences" : "none"}
                    keyboardType={kind === "number" ? "number-pad" : "default"}
                    onChangeText={(text) => set(kind === "number" ? (text === "" ? undefined : Number(text.replace(/\D/g, ""))) : text)}
                  />
                )
              })}
              {block.type === "image" ? <Button title="Enviar imagem" compact variant="secondary" onPress={() => void upload(index, block)} /> : null}
              {block.type === "table" ? (
                <CellEditor cells={(block.props.cells as string[][]) ?? [["", ""]]} onChange={(cells) => replace(index, { ...block, props: { ...block.props, cells } })} />
              ) : null}
              {block.children ? (
                <BlockList nested root={root} blocks={block.children} onChange={(children) => replace(index, { ...block, children })} />
              ) : null}
            </>
          ) : null}
        </Card>
      ))}
      {/* A row holds only columns; columns and containers hold simple blocks. */}
      {blocks[0]?.type !== "column" ? (
        <PickerField
          label="Adicionar elemento"
          placeholder="Escolha o tipo"
          options={(nested ? [...LEAF] : [...LEAF, "row" as const, "container" as const]).map((t) => ({ id: t, name: TYPE_LABELS[t] }))}
          value={[]}
          onChange={(v) => v[0] && void add(v[0])}
        />
      ) : null}
    </View>
  )
}
