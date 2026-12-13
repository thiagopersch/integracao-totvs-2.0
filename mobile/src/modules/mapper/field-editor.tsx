/** One field of a step (web campo-row): type, label, display condition, actions, layout and columns. */
import { useState } from "react"
import { View } from "react-native"

import { ColorField } from "@/components/color-field"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { Button, Card, IconButton, Muted, Row, SectionTitle, SwitchRow, TextField, Body } from "@/components/ui"
import { uuid } from "@/lib/ids"
import { spacing } from "@/theme/theme"

import {
  MAPEADOR_CAMPO_TIPO_LABELS,
  normalizeLargura,
  type MapeadorCampo,
  type MapeadorCampoTipo,
  type MapeadorColuna,
  type MapeadorEtapaDTO,
} from "./types"

const LIST_TYPES: MapeadorCampoTipo[] = ["select", "radio", "check", "pagamento_formas"]
const TEXT_TYPES: MapeadorCampoTipo[] = ["titulo_pagina", "label_destaque", "texto_informativo"]
const NOT_REFERENCEABLE: MapeadorCampoTipo[] = ["botao", "texto_informativo", "titulo_pagina", "label_destaque", "divisor", "condicional", "popup", "agrupamento"]
const NO_ALIGNMENT: MapeadorCampoTipo[] = ["divisor", "condicional", "agrupamento"]
const MAX_COLUMNS = 4

const widthOptions = Array.from({ length: 12 }, (_, i) => 12 - i).map((n) => ({
  id: String(n),
  name: `${n} ${n === 1 ? "coluna" : "colunas"} (${Math.round((n / 12) * 100)}%)`,
}))

export const newField = (): MapeadorCampo => ({ id: uuid(), tipo: "texto", label: "Novo campo", obrigatorio: false })
const newColumn = (): MapeadorColuna => ({ id: uuid(), largura: 6, campos: [] })

function conditionLabel(ref: MapeadorCampo | undefined, value: string | boolean | undefined) {
  if (!ref) return ""
  if (typeof value === "boolean") return `Só aparece se "${ref.label}" ${value ? "estiver marcado" : "não estiver marcado"}`
  return `Só aparece se "${ref.label}" = "${value}"`
}

export function FieldEditor({
  field,
  stages,
  siblings,
  onSave,
  onClose,
}: {
  field: MapeadorCampo
  stages: MapeadorEtapaDTO[]
  siblings: MapeadorCampo[]
  onSave: (field: MapeadorCampo) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(field)
  const [options, setOptions] = useState((field.opcoesLista ?? []).join(", "))
  const patch = (p: Partial<MapeadorCampo>) => setDraft((d) => ({ ...d, ...p }))

  const candidates = siblings.filter((c) => c.id !== draft.id && !NOT_REFERENCEABLE.includes(c.tipo))
  const ref = candidates.find((c) => c.id === draft.condicaoRefCampoId)
  const popups = stages.flatMap((e) => e.camposPorEtapa).filter((p) => p.tipo === "popup")
  const columns = draft.colunas ?? []
  const isGroup = draft.tipo === "agrupamento"

  const applyCondition = (refId: string | null, value: string | boolean | undefined) => {
    const target = candidates.find((c) => c.id === refId)
    patch({ condicaoRefCampoId: refId, condicaoRefValor: value, condicaoExibicao: refId ? conditionLabel(target, value) : undefined })
  }
  const setColumn = (columnId: string, p: Partial<MapeadorColuna>) =>
    patch({ colunas: columns.map((c) => (c.id === columnId ? { ...c, ...p } : c)) })

  const save = () =>
    onSave(
      LIST_TYPES.includes(draft.tipo)
        ? { ...draft, opcoesLista: options.split(",").map((s) => s.trim()).filter(Boolean) }
        : draft
    )

  return (
    <SheetModal visible title={draft.label || "Campo"} onClose={onClose} applyLabel="Salvar" onApply={save}>
      <PickerField
        label="Tipo"
        options={Object.entries(MAPEADOR_CAMPO_TIPO_LABELS).map(([id, name]) => ({ id, name }))}
        value={[draft.tipo]}
        onChange={(ids) => {
          const tipo = ids[0] as MapeadorCampoTipo | undefined
          if (tipo) patch({ tipo, colunas: tipo === "agrupamento" ? (draft.colunas ?? [newColumn()]) : draft.colunas })
        }}
      />
      <TextField label={isGroup ? "Nome do agrupamento (uso interno)" : "Nome do campo"} value={draft.label} onChangeText={(label) => patch({ label })} />
      {!isGroup ? <SwitchRow label="Obrigatório" value={!!draft.obrigatorio} onChange={(obrigatorio) => patch({ obrigatorio })} /> : null}

      <SectionTitle>Condição de exibição</SectionTitle>
      {draft.condicaoExibicao ? <Muted>{draft.condicaoExibicao}</Muted> : null}
      {!candidates.length ? (
        <Muted>Adicione outro campo neste passo para poder condicionar a exibição.</Muted>
      ) : (
        <>
          <PickerField
            label="Só aparece se o campo"
            options={candidates.map((c) => ({ id: c.id, name: c.label }))}
            value={draft.condicaoRefCampoId ? [draft.condicaoRefCampoId] : []}
            onChange={(ids) => {
              const target = candidates.find((c) => c.id === ids[0])
              if (!target) return applyCondition(null, undefined)
              applyCondition(target.id, target.opcoesLista?.length ? target.opcoesLista[0] : target.tipo === "check" ? true : "")
            }}
            placeholder="Sempre visível"
            clearable
          />
          {ref ? (
            ref.opcoesLista?.length ? (
              <PickerField
                label="for igual a"
                options={ref.opcoesLista.map((o) => ({ id: o, name: o }))}
                value={[String(draft.condicaoRefValor ?? "")]}
                onChange={(ids) => applyCondition(ref.id, ids[0] ?? "")}
              />
            ) : ref.tipo === "check" ? (
              <PickerField
                label="Estado"
                options={[
                  { id: "true", name: "estiver marcado" },
                  { id: "false", name: "não estiver marcado" },
                ]}
                value={[draft.condicaoRefValor === false ? "false" : "true"]}
                onChange={(ids) => applyCondition(ref.id, ids[0] !== "false")}
              />
            ) : (
              <TextField label="Valor exato do campo" value={String(draft.condicaoRefValor ?? "")} onChangeText={(v) => applyCondition(ref.id, v)} />
            )
          ) : null}
        </>
      )}

      {!isGroup ? (
        <PickerField
          label="Ação: ir para etapa"
          options={stages.map((e) => ({ id: e.id, name: e.nome }))}
          value={draft.acaoDestinoEtapaId ? [draft.acaoDestinoEtapaId] : []}
          onChange={(ids) => patch({ acaoDestinoEtapaId: ids[0] ?? null })}
          placeholder="Padrão (próximo item)"
          clearable
        />
      ) : null}
      {draft.tipo === "botao" ? (
        <PickerField
          label="Ação especial do botão"
          options={[
            { id: "popup", name: "Abrir pop-up" },
            { id: "download", name: "Simular download" },
          ]}
          value={draft.acaoBotao ? [draft.acaoBotao] : []}
          onChange={(ids) => patch({ acaoBotao: ids[0] as MapeadorCampo["acaoBotao"] })}
          placeholder="Nenhuma"
          clearable
        />
      ) : null}
      {draft.tipo === "botao" && draft.acaoBotao === "popup" ? (
        popups.length ? (
          <PickerField
            label="Qual pop-up"
            options={popups.map((p) => ({ id: p.id, name: p.titulo || "Pop-up" }))}
            value={draft.popupPassoId ? [draft.popupPassoId] : []}
            onChange={(ids) => patch({ popupPassoId: ids[0] ?? null })}
            placeholder="Selecione o pop-up"
          />
        ) : (
          <Muted>{'Nenhum passo do tipo "Pop-up" neste projeto ainda. Crie um no Mapeamento.'}</Muted>
        )
      ) : null}
      {draft.tipo === "botao" && draft.acaoBotao === "download" ? (
        <>
          <TextField label="Nome do arquivo" value={draft.downloadNomeArquivo ?? ""} onChangeText={(v) => patch({ downloadNomeArquivo: v })} placeholder="Documento.pdf" />
          <TextField label="Mensagem de sucesso" value={draft.downloadMensagem ?? ""} onChangeText={(v) => patch({ downloadMensagem: v })} placeholder="Arquivo gerado com sucesso!" />
        </>
      ) : null}

      <PickerField label="Largura no protótipo" options={widthOptions} value={[String(normalizeLargura(draft.largura))]} onChange={(ids) => patch({ largura: Number(ids[0]) || 12 })} />
      <SwitchRow label="Começar em uma nova linha" value={!!draft.novaLinha} onChange={(novaLinha) => patch({ novaLinha })} />
      {LIST_TYPES.includes(draft.tipo) ? (
        <TextField label="Opções da lista (separadas por vírgula)" value={options} onChangeText={setOptions} placeholder="Opção A, Opção B, Opção C" multiline />
      ) : null}
      {!NO_ALIGNMENT.includes(draft.tipo) ? (
        <PickerField
          label="Alinhamento"
          options={[
            { id: "left", name: "Esquerda" },
            { id: "center", name: "Centro" },
            { id: "right", name: "Direita" },
          ]}
          value={[draft.alinhamento ?? "left"]}
          onChange={(ids) => patch({ alinhamento: (ids[0] as MapeadorCampo["alinhamento"]) ?? "left" })}
        />
      ) : null}
      {TEXT_TYPES.includes(draft.tipo) ? (
        <>
          <ColorField label="Cor do texto" value={draft.cor || "#2b2b3c"} onChange={(cor) => patch({ cor })} />
          {draft.cor ? <Button title="Redefinir cor" compact variant="ghost" onPress={() => patch({ cor: undefined })} /> : null}
        </>
      ) : null}

      {isGroup ? (
        <View style={{ gap: spacing.sm }}>
          <SectionTitle>{`Colunas (${columns.length}/${MAX_COLUMNS})`}</SectionTitle>
          {columns.map((column, i) => (
            <Card key={column.id}>
              <Row>
                <Body>Coluna {i + 1}</Body>
                <View style={{ flex: 1 }} />
                {columns.length > 1 ? (
                  <IconButton icon="trash-outline" label={`Remover coluna ${i + 1}`} onPress={() => patch({ colunas: columns.filter((c) => c.id !== column.id) })} />
                ) : null}
              </Row>
              <PickerField label="Largura" options={widthOptions} value={[String(normalizeLargura(column.largura))]} onChange={(ids) => setColumn(column.id, { largura: Number(ids[0]) || 12 })} />
              <Muted>{`${column.campos.length} ${column.campos.length === 1 ? "campo" : "campos"}`}</Muted>
            </Card>
          ))}
          <Muted>Os campos de cada coluna são adicionados e editados no próprio passo.</Muted>
          {columns.length < MAX_COLUMNS ? (
            <Button title="Adicionar coluna" compact variant="secondary" icon="add" onPress={() => patch({ colunas: [...columns, newColumn()] })} />
          ) : null}
        </View>
      ) : null}

    </SheetModal>
  )
}
