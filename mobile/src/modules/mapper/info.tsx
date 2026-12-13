/** "Informações adicionais" (edit) and "Visualizador" (read the whole mapping) of a project. */
import { useState } from "react"
import { ScrollView, View } from "react-native"

import { PickerField } from "@/components/picker"
import { Badge, Body, Button, Card, InfoRow, Muted, Row, SectionTitle, TextField } from "@/components/ui"
import { spacing, useTheme } from "@/theme/theme"

import type { ProjectStore } from "./data"
import { flattenCampos, MAPEADOR_CAMPO_TIPO_LABELS, type MapeadorInformacoesAdicionais } from "./types"

const FIELDS = [
  ["idProcessoSeletivo", "Identificador (ID) do Processo Seletivo"],
  ["idRelatorioContrato", "Identificador (ID) do relatório do contrato"],
  ["classificacaoConvocacao", "Classificação/Convocação"],
  ["criterioClassificacao", "Critério para classificação"],
  ["agendamento", "Agendamento"],
] as const

const options = (values: string[]) => values.map((value) => ({ id: value, name: value }))

const SELECTS: Record<string, { id: string; name: string }[]> = {
  classificacaoConvocacao: options([
    "TOTVS | Manual pela IEs",
    "TOTVS | Automática por nota",
    "TOTVS | Automática ao concluir etapa anterior",
    "Fluxo de automação | Automática por nota",
    "Fluxo de automação | Automática ao concluir etapa anterior",
  ]),
  agendamento: options(["Rubeus | App Agenda", "TOTVS | Agendamento nativo", "Não"]),
}

export function InfoTab({ store, canUpdate }: { store: ProjectStore; canUpdate: boolean }) {
  const { id, projeto, patch, write } = store
  const [draft, setDraft] = useState<MapeadorInformacoesAdicionais | null>(null)
  if (!projeto) return null
  const values = draft ?? projeto.informacoesAdicionais

  const save = (next: MapeadorInformacoesAdicionais) => {
    setDraft(null)
    patch((p) => ({ ...p, informacoesAdicionais: next }))
    void write("mapeador.updateInfo", id, next)
  }

  return (
    <View style={{ gap: spacing.md }}>
      <Muted>Dados de apoio do processo, sem relação direta com um campo específico.</Muted>
      {FIELDS.map(([field, label]) =>
        SELECTS[field] ? (
          <PickerField
            key={field}
            label={label}
            options={SELECTS[field]}
            value={values[field] ? [values[field]] : []}
            onChange={(ids) => save({ ...values, [field]: ids[0] ?? "" })}
            placeholder="— selecionar —"
            disabled={!canUpdate}
          />
        ) : (
          <TextField
            key={field}
            label={label}
            value={values[field] ?? ""}
            editable={canUpdate}
            onChangeText={(v) => setDraft({ ...values, [field]: v })}
            onEndEditing={() => draft && save(draft)}
          />
        )
      )}
    </View>
  )
}

export function ViewerTab({ store, onExportXlsx, onExportPdf }: { store: ProjectStore; onExportXlsx: () => void; onExportPdf: () => void }) {
  const { colors } = useTheme()
  const { projeto } = store
  if (!projeto) return null

  return (
    <View style={{ gap: spacing.md }}>
      <Row wrap>
        <Button title="Exportar Excel" compact icon="download-outline" variant="secondary" onPress={onExportXlsx} />
        <Button title="Exportar PDF" compact icon="document-outline" variant="secondary" onPress={onExportPdf} />
      </Row>
      <SectionTitle>{`Etapas da ficha — ${projeto.nome}`}</SectionTitle>
      {projeto.etapas.map((stage, i) => (
        <Card key={stage.id}>
          <Body>{`${i + 1}. ${stage.nome}`}</Body>
          {stage.condicao ? <InfoRow label="Condição para liberar a etapa">{stage.condicao}</InfoRow> : null}
          {stage.regras ? <InfoRow label="Regras/Validações">{stage.regras}</InfoRow> : null}
        </Card>
      ))}
      <SectionTitle>Informações adicionais</SectionTitle>
      <Card>
        {FIELDS.map(([field, label]) => (
          <InfoRow key={field} label={label}>
            {projeto.informacoesAdicionais[field] || "-"}
          </InfoRow>
        ))}
      </Card>
      <SectionTitle>Campos por etapa</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md, alignItems: "flex-start" }}>
        {projeto.etapas.map((stage) => (
          <View key={stage.id} style={{ width: 280, gap: spacing.sm }}>
            <Body style={{ fontWeight: "600", textAlign: "center" }}>{stage.nome}</Body>
            {stage.camposPorEtapa.map((step) => (
              <Card key={step.id}>
                <Body style={{ fontWeight: "600", color: colors.primary }}>{step.titulo}</Body>
                {flattenCampos(step.campos).map((field) =>
                  field.tipo === "botao" ? (
                    <Body key={field.id} style={{ textAlign: "center", fontWeight: "600" }}>{`[ ${field.label} ]`}</Body>
                  ) : (
                    <Row key={field.id} style={{ justifyContent: "space-between" }}>
                      <Body style={{ flex: 1, fontSize: 13 }}>{`${field.label}${field.obrigatorio ? " *" : ""}`}</Body>
                      <View>
                        <Badge label={MAPEADOR_CAMPO_TIPO_LABELS[field.tipo]?.replace("Campo - ", "") ?? field.tipo} color={colors.muted} />
                      </View>
                    </Row>
                  )
                )}
              </Card>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  )
}
