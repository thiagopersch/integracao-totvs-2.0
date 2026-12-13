/** "Etapas da ficha": order, name, release condition and rules of each stage. */
import { useState } from "react"
import { Alert, View } from "react-native"

import { SheetModal } from "@/components/sheet-modal"
import { Body, Button, Card, IconButton, Muted, Row, TextField } from "@/components/ui"
import { move } from "@/lib/ids"
import { spacing } from "@/theme/theme"

import type { ProjectStore } from "./data"
import type { MapeadorEtapaDTO } from "./types"

export function StagesSection({ store, canUpdate }: { store: ProjectStore; canUpdate: boolean }) {
  const { id, projeto, patch, reload, write, saveStage } = store
  const [name, setName] = useState("")
  const [editing, setEditing] = useState<MapeadorEtapaDTO | null>(null)
  const [busy, setBusy] = useState(false)
  if (!projeto) return null
  const stages = projeto.etapas

  const reorder = (index: number, by: -1 | 1) => {
    const next = move(stages, index, by).map((e, i) => ({ ...e, ordem: i + 1 }))
    patch((p) => ({ ...p, etapas: next }))
    void write("mapeador.reorderStages", id, next.map((e) => e.id))
  }
  const run = async (name_: string, ...args: unknown[]) => {
    setBusy(true)
    const ok = await write(name_, ...args)
    if (ok) await reload()
    setBusy(false)
    return !!ok
  }
  const add = async () => {
    if (name.trim() && (await run("mapeador.createStage", id, name.trim()))) setName("")
  }
  const remove = (stage: MapeadorEtapaDTO) =>
    Alert.alert("Excluir etapa", "A etapa e seus campos serão removidos do mapeamento.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: () => void run("mapeador.deleteStage", stage.id, id) },
    ])

  return (
    <View style={{ gap: spacing.sm }}>
      <Muted>A ordem aqui define a ordem das colunas no visualizador e do stepper no protótipo.</Muted>
      {stages.map((stage, i) => (
        <Card key={stage.id} onPress={canUpdate ? () => setEditing(stage) : undefined}>
          <Body>{`${i + 1}. ${stage.nome}`}</Body>
          {stage.condicao ? <Muted>Libera: {stage.condicao}</Muted> : null}
          {stage.regras ? <Muted numberOfLines={3}>{stage.regras}</Muted> : null}
          {canUpdate ? (
            <Row>
              <View style={{ flex: 1 }} />
              {i > 0 ? <IconButton icon="arrow-up" label="Mover etapa para cima" onPress={() => reorder(i, -1)} /> : null}
              {i < stages.length - 1 ? <IconButton icon="arrow-down" label="Mover etapa para baixo" onPress={() => reorder(i, 1)} /> : null}
              <IconButton icon="copy-outline" label="Duplicar etapa" onPress={() => void run("mapeador.duplicateStage", stage.id, id)} />
              <IconButton icon="trash-outline" label="Excluir etapa" onPress={() => remove(stage)} />
            </Row>
          ) : null}
        </Card>
      ))}
      {canUpdate ? (
        <>
          <TextField label="Nova etapa" value={name} onChangeText={setName} placeholder="Nome da nova etapa" onSubmitEditing={add} />
          <Button title="Adicionar etapa" icon="add" variant="secondary" disabled={!name.trim()} loading={busy} onPress={add} />
        </>
      ) : null}
      {editing ? (
        <StageSheet
          stage={editing}
          onClose={() => setEditing(null)}
          onSave={(data) => {
            void saveStage(editing.id, data)
            setEditing(null)
          }}
        />
      ) : null}
    </View>
  )
}

function StageSheet({
  stage,
  onSave,
  onClose,
}: {
  stage: MapeadorEtapaDTO
  onSave: (data: Partial<MapeadorEtapaDTO>) => void
  onClose: () => void
}) {
  const [nome, setNome] = useState(stage.nome)
  const [condicao, setCondicao] = useState(stage.condicao ?? "")
  const [regras, setRegras] = useState(stage.regras ?? "")
  return (
    <SheetModal
      visible
      title="Etapa"
      onClose={onClose}
      applyLabel="Salvar"
      applyDisabled={!nome.trim()}
      onApply={() => onSave({ nome: nome.trim(), condicao, regras })}
    >
      <TextField label="Nome da etapa" value={nome} onChangeText={setNome} />
      <TextField label="Condição para liberar a etapa" value={condicao} onChangeText={setCondicao} multiline />
      <TextField label="Regras/Validações" value={regras} onChangeText={setRegras} multiline />
    </SheetModal>
  )
}
