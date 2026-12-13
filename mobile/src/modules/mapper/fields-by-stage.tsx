/** "Campos por etapa": the steps of the selected stage, their fields (and columns) and feedbacks. */
import { useState } from "react"
import { ScrollView, View } from "react-native"

import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { Body, Button, Card, Chip, IconButton, Muted, Row, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { move, uuid } from "@/lib/ids"
import { ActionSheet, type Action } from "@/modules/projects/action-sheet"
import { spacing } from "@/theme/theme"

import { allContainerIds, findContainerOf, getContainer, isContainerWithin, ROOT_CONTAINER, setContainer } from "./containers"
import type { ProjectStore } from "./data"
import { FieldEditor, newField } from "./field-editor"
import {
  MAPEADOR_CAMPO_TIPO_LABELS,
  MAPEADOR_FEEDBACK_TIPO_LABELS,
  type MapeadorCampo,
  type MapeadorEtapaDTO,
  type MapeadorFeedback,
  type MapeadorPasso,
  type MapeadorPassoTipo,
} from "./types"

const STEP_TYPES: Record<MapeadorPassoTipo, string> = { passo: "Passo", popup: "Pop-up", pagina: "Página" }

export function FieldsByStage({ store, canUpdate }: { store: ProjectStore; canUpdate: boolean }) {
  const { projeto, saveStage } = store
  const [stageId, setStageId] = useState<string | null>(null)
  const [open, setOpen] = useState<string[]>([])
  if (!projeto) return null
  const stage = projeto.etapas.find((e) => e.id === stageId) ?? projeto.etapas[0]
  if (!stage) return <Muted>Adicione uma etapa acima para começar a montar os campos.</Muted>

  const steps = stage.camposPorEtapa
  const saveSteps = (camposPorEtapa: MapeadorPasso[]) => void saveStage(stage.id, { camposPorEtapa })

  return (
    <View style={{ gap: spacing.sm }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {projeto.etapas.map((e, i) => (
          <Chip key={e.id} label={`${i + 1}. ${e.nome}`} selected={e.id === stage.id} onPress={() => setStageId(e.id)} />
        ))}
      </ScrollView>

      {steps.map((step, index) => (
        <StepCard
          key={step.id}
          step={step}
          stages={projeto.etapas}
          canUpdate={canUpdate}
          expanded={open.includes(step.id)}
          onToggle={() => setOpen((o) => (o.includes(step.id) ? o.filter((x) => x !== step.id) : [...o, step.id]))}
          onChange={(next) => saveSteps(steps.map((s) => (s.id === next.id ? next : s)))}
          onMove={(by) => saveSteps(move(steps, index, by))}
          onRemove={() => saveSteps(steps.filter((s) => s.id !== step.id))}
          canMoveUp={index > 0}
          canMoveDown={index < steps.length - 1}
        />
      ))}
      {canUpdate ? (
        <Button
          title="Adicionar passo"
          icon="add"
          variant="secondary"
          onPress={() => saveSteps([...steps, { id: uuid(), tipo: "passo", titulo: "Passo", campos: [] }])}
        />
      ) : null}

      <Feedbacks key={stage.id} stage={stage} canUpdate={canUpdate} onSave={(feedbacks) => void saveStage(stage.id, { feedbacks })} />
    </View>
  )
}

function StepCard({
  step,
  stages,
  canUpdate,
  expanded,
  onToggle,
  onChange,
  onMove,
  onRemove,
  canMoveUp,
  canMoveDown,
}: {
  step: MapeadorPasso
  stages: MapeadorEtapaDTO[]
  canUpdate: boolean
  expanded: boolean
  onToggle: () => void
  onChange: (step: MapeadorPasso) => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
  canMoveUp: boolean
  canMoveDown: boolean
}) {
  const [editing, setEditing] = useState<MapeadorCampo | null>(null)
  const [settings, setSettings] = useState(false)
  const [menu, setMenu] = useState<{ field: MapeadorCampo; page: "main" | "move" } | null>(null)

  const setFields = (campos: MapeadorCampo[]) => onChange({ ...step, campos })
  const setIn = (container: string, items: MapeadorCampo[]) => setFields(setContainer(step.campos, container, items))
  const containerOf = (field: MapeadorCampo) => findContainerOf(step.campos, field.id) ?? ROOT_CONTAINER

  const columnNames = new Map<string, string>()
  const nameColumns = (fields: MapeadorCampo[], prefix: string) => {
    for (const field of fields) {
      field.colunas?.forEach((column, i) => {
        const name = `${prefix}${field.label || "Agrupamento"} · coluna ${i + 1}`
        columnNames.set(`coluna:${column.id}`, name)
        nameColumns(column.campos, `${name} › `)
      })
    }
  }
  nameColumns(step.campos, "")

  const menuActions = (): Action[] => {
    if (!menu) return []
    const { field, page } = menu
    const container = containerOf(field)
    const items = getContainer(step.campos, container)
    const index = items.findIndex((f) => f.id === field.id)
    if (page === "move") {
      return allContainerIds(step.campos)
        .filter((id) => id !== container && !(field.tipo === "agrupamento" && isContainerWithin(field, id)))
        .map((id) => ({
          label: id === ROOT_CONTAINER ? "Fora dos agrupamentos" : (columnNames.get(id) ?? "Coluna"),
          onPress: () => {
            const removed = setContainer(step.campos, container, items.filter((f) => f.id !== field.id))
            setFields(setContainer(removed, id, [...getContainer(removed, id), field]))
          },
        }))
    }
    return [
      { label: "Editar", icon: "pencil-outline", onPress: () => setEditing(field) },
      ...(index > 0 ? [{ label: "Subir", icon: "arrow-up" as const, onPress: () => setIn(container, move(items, index, -1)) }] : []),
      ...(index < items.length - 1
        ? [{ label: "Descer", icon: "arrow-down" as const, onPress: () => setIn(container, move(items, index, 1)) }]
        : []),
      ...(allContainerIds(step.campos).length > 1
        ? [{ label: "Mover para…", icon: "swap-horizontal" as const, keepOpen: true, onPress: () => setMenu({ field, page: "move" }) }]
        : []),
      {
        label: "Remover campo",
        icon: "trash-outline",
        destructive: true,
        onPress: () => setIn(container, items.filter((f) => f.id !== field.id)),
      },
    ]
  }

  const renderFields = (fields: MapeadorCampo[], depth: number) =>
    fields.map((field) => (
      <View key={field.id} style={{ gap: spacing.xs, paddingLeft: depth * spacing.md }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Body>{`${field.label || "Campo"}${field.obrigatorio ? " *" : ""}`}</Body>
            <Muted style={{ fontSize: 12 }}>
              {MAPEADOR_CAMPO_TIPO_LABELS[field.tipo]}
              {field.condicaoExibicao ? ` · ${field.condicaoExibicao}` : ""}
            </Muted>
          </View>
          {canUpdate ? (
            <>
              <IconButton icon="pencil-outline" label={`Editar ${field.label}`} onPress={() => setEditing(field)} />
              <IconButton icon="ellipsis-horizontal" label={`Ações de ${field.label}`} onPress={() => setMenu({ field, page: "main" })} />
            </>
          ) : null}
        </Row>
        {field.colunas?.map((column, i) => (
          <View key={column.id} style={{ paddingLeft: spacing.md, gap: spacing.xs }}>
            <Muted style={{ fontSize: 12 }}>{`Coluna ${i + 1}`}</Muted>
            {renderFields(column.campos, depth)}
            {canUpdate ? (
              <Button
                title="Adicionar campo na coluna"
                compact
                variant="ghost"
                icon="add"
                onPress={() => setIn(`coluna:${column.id}`, [...column.campos, newField()])}
              />
            ) : null}
          </View>
        ))}
      </View>
    ))

  return (
    <Card>
      <Row>
        <View style={{ flex: 1 }}>
          <Body>{step.titulo || STEP_TYPES[step.tipo]}</Body>
          <Muted style={{ fontSize: 12 }}>{`${STEP_TYPES[step.tipo]} · ${step.campos.length} ${step.campos.length === 1 ? "campo" : "campos"}`}</Muted>
        </View>
        <IconButton icon={expanded ? "chevron-up" : "chevron-down"} label={expanded ? "Recolher passo" : "Expandir passo"} onPress={onToggle} />
      </Row>
      {expanded ? (
        <View style={{ gap: spacing.sm }}>
          {canUpdate ? (
            <Row>
              <View style={{ flex: 1 }} />
              <IconButton icon="settings-outline" label="Configurar passo" onPress={() => setSettings(true)} />
              {canMoveUp ? <IconButton icon="arrow-up" label="Mover passo para cima" onPress={() => onMove(-1)} /> : null}
              {canMoveDown ? <IconButton icon="arrow-down" label="Mover passo para baixo" onPress={() => onMove(1)} /> : null}
              <IconButton icon="trash-outline" label="Remover passo" onPress={onRemove} />
            </Row>
          ) : null}
          {renderFields(step.campos, 0)}
          {canUpdate ? (
            <Button title="Adicionar campo" compact icon="add" variant="secondary" onPress={() => setFields([...step.campos, newField()])} />
          ) : null}
        </View>
      ) : null}

      <ActionSheet
        visible={!!menu}
        title={menu?.page === "move" ? "Mover para" : (menu?.field.label ?? "")}
        actions={menuActions()}
        onClose={() => setMenu(null)}
      />
      {editing ? (
        <FieldEditor
          field={editing}
          stages={stages}
          siblings={getContainer(step.campos, containerOf(editing))}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            const container = containerOf(next)
            setIn(container, getContainer(step.campos, container).map((f) => (f.id === next.id ? next : f)))
            setEditing(null)
          }}
        />
      ) : null}
      {settings ? (
        <StepSheet
          step={step}
          onClose={() => setSettings(false)}
          onSave={(next) => {
            onChange(next)
            setSettings(false)
          }}
        />
      ) : null}
    </Card>
  )
}

function StepSheet({ step, onSave, onClose }: { step: MapeadorPasso; onSave: (step: MapeadorPasso) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(step)
  return (
    <SheetModal visible title="Passo" onClose={onClose} applyLabel="Salvar" onApply={() => onSave(draft)}>
      <PickerField
        label="Tipo"
        options={Object.entries(STEP_TYPES).map(([id, name]) => ({ id, name }))}
        value={[draft.tipo]}
        onChange={(ids) => ids[0] && setDraft({ ...draft, tipo: ids[0] as MapeadorPassoTipo })}
      />
      <TextField label="Título do passo" value={draft.titulo} onChangeText={(titulo) => setDraft({ ...draft, titulo })} />
      <SwitchRow
        label="Ocultar botão Avançar automático"
        description="Só tem efeito se o passo não tiver nenhum campo do tipo Botão"
        value={!!draft.ocultarBotaoAvancar}
        onChange={(ocultarBotaoAvancar) => setDraft({ ...draft, ocultarBotaoAvancar })}
      />
    </SheetModal>
  )
}

function Feedbacks({
  stage,
  canUpdate,
  onSave,
}: {
  stage: MapeadorEtapaDTO
  canUpdate: boolean
  onSave: (feedbacks: MapeadorFeedback[]) => void
}) {
  const [status, setStatus] = useState("")
  const [editing, setEditing] = useState<number | null>(null)
  const feedbacks = stage.feedbacks

  const add = () => {
    if (!status.trim()) return
    onSave([...feedbacks, { feedback: status.trim(), logic: "", tipo: "positivo", botaoNoPortal: false, botaoLabel: "Acessar" }])
    setStatus("")
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <SectionTitle>{`Feedbacks da etapa "${stage.nome}"`}</SectionTitle>
      <Muted>
        Cada situação possível desta etapa no portal do candidato (ex.: Aprovado, Reprovado, Aguardando correção). Aparecem na
        timeline do protótipo, com a lógica no tooltip.
      </Muted>
      {feedbacks.map((fb, index) => (
        <Card key={index} onPress={canUpdate ? () => setEditing(index) : undefined}>
          <Row>
            <View style={{ flex: 1 }}>
              <Body>{fb.feedback}</Body>
              <Muted style={{ fontSize: 12 }}>{MAPEADOR_FEEDBACK_TIPO_LABELS[fb.tipo as keyof typeof MAPEADOR_FEEDBACK_TIPO_LABELS] ?? fb.tipo}</Muted>
              {fb.logic ? <Muted>{fb.logic}</Muted> : null}
              {fb.botaoNoPortal ? <Muted style={{ fontSize: 12 }}>Botão no portal: {fb.botaoLabel || "Acessar"}</Muted> : null}
            </View>
            {canUpdate ? (
              <IconButton icon="close" label="Remover feedback" onPress={() => onSave(feedbacks.filter((_, i) => i !== index))} />
            ) : null}
          </Row>
        </Card>
      ))}
      {canUpdate ? (
        <>
          <TextField label="Novo status" value={status} onChangeText={setStatus} placeholder="Ex.: Aprovado" onSubmitEditing={add} />
          <Button title="Adicionar feedback" compact icon="add" variant="secondary" disabled={!status.trim()} onPress={add} />
        </>
      ) : null}
      {editing !== null && feedbacks[editing] ? (
        <FeedbackSheet
          feedback={feedbacks[editing]}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            onSave(feedbacks.map((f, i) => (i === editing ? next : f)))
            setEditing(null)
          }}
        />
      ) : null}
    </View>
  )
}

function FeedbackSheet({
  feedback,
  onSave,
  onClose,
}: {
  feedback: MapeadorFeedback
  onSave: (feedback: MapeadorFeedback) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(feedback)
  return (
    <SheetModal visible title="Feedback" onClose={onClose} applyLabel="Salvar" onApply={() => onSave(draft)}>
      <TextField label="Status exibido" value={draft.feedback} onChangeText={(v) => setDraft({ ...draft, feedback: v })} />
      <TextField label="Quando aparece" value={draft.logic} onChangeText={(logic) => setDraft({ ...draft, logic })} placeholder="Ex: Inscrição finalizada na ficha" multiline />
      <PickerField
        label="Tipo"
        options={Object.entries(MAPEADOR_FEEDBACK_TIPO_LABELS).map(([id, name]) => ({ id, name }))}
        value={[draft.tipo]}
        onChange={(ids) => ids[0] && setDraft({ ...draft, tipo: ids[0] })}
      />
      <SwitchRow label="Botão no portal" value={!!draft.botaoNoPortal} onChange={(botaoNoPortal) => setDraft({ ...draft, botaoNoPortal })} />
      {draft.botaoNoPortal ? (
        <TextField label="Texto do botão" value={draft.botaoLabel ?? ""} onChangeText={(botaoLabel) => setDraft({ ...draft, botaoLabel })} placeholder="Acessar" />
      ) : null}
    </SheetModal>
  )
}
