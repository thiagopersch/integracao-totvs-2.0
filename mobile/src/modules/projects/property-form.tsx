/** Nova / editar propriedade (web form dialog): entity, type, options, rules and a live preview. */
import { useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpcMutation } from "@/api/rpc"
import { ColorField } from "@/components/color-field"
import { DateField, TimeField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Button, Card, FieldMessage, IconButton, Muted, Row, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { parseDecimal } from "@/lib/format"
import { spacing } from "@/theme/theme"

import { CustomFieldInputs, FIELD_TYPE_LABELS, OPTION_TYPES, type CustomFieldDef, type CustomFieldValues, type FieldOption, type FieldType } from "./fields"

export type PropertyRow = CustomFieldDef & { usageCount: number; createdAt: string }

export const ENTITY_LABELS = { PROJECT: "Projeto", TASK: "Tarefa" } as const
export const ENTITY_COLORS = { PROJECT: "#6366f1", TASK: "#0ea5e9" } as const

const OPTION_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#0ea5e9", "#a855f7", "#64748b"]

/** Rules each type accepts (server: CONFIG_KEYS_BY_TYPE). */
const CONFIG_KEYS: Record<FieldType, string[]> = {
  TEXT: ["placeholder", "minLength", "maxLength"],
  LONG_TEXT: ["placeholder", "minLength", "maxLength"],
  NUMBER: ["placeholder", "min", "max", "integer"],
  CURRENCY: ["min", "max"],
  DATE: ["minDate", "maxDate"],
  DATETIME: ["minDate", "maxDate"],
  TIME: ["minTime", "maxTime"],
  SELECT: [],
  MULTISELECT: ["minSelected", "maxSelected"],
  CHECKBOX_GROUP: ["minSelected", "maxSelected"],
  BOOLEAN: [],
  CHECKBOX: [],
  USER: [],
  URL: ["placeholder"],
}

const NUMBER_RULES: [string, string][] = [
  ["minLength", "Mínimo de caracteres"],
  ["maxLength", "Máximo de caracteres"],
  ["min", "Valor mínimo"],
  ["max", "Valor máximo"],
  ["minSelected", "Mínimo de opções marcadas"],
  ["maxSelected", "Máximo de opções marcadas"],
]

let optionCounter = 0
const newOption = (index: number): FieldOption => ({
  id: `opt-${Date.now().toString(36)}-${++optionCounter}-${Math.floor(Math.random() * 1e6).toString(36)}`,
  label: "",
  color: OPTION_COLORS[index % OPTION_COLORS.length],
})

export function PropertyForm({ row, users, onClose }: { row: PropertyRow | null; users: { id: string; name: string }[]; onClose: () => void }) {
  const toast = useToast()
  const save = useRpcMutation(row ? "projects.updateField" : "projects.createField")
  const [entity, setEntity] = useState<"PROJECT" | "TASK">(row?.entity ?? "PROJECT")
  const [type, setType] = useState<FieldType>(row?.type ?? "TEXT")
  const [label, setLabel] = useState(row?.label ?? "")
  const [helpText, setHelpText] = useState(row?.helpText ?? "")
  const [required, setRequired] = useState(row?.required ?? false)
  const [showInList, setShowInList] = useState(row?.showInList ?? false)
  const [status, setStatus] = useState(row?.status ?? true)
  const [options, setOptions] = useState<FieldOption[]>(row?.options ?? [])
  // Numbers stay as typed text until saving.
  const [config, setConfig] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(Object.entries(row?.config ?? {}).map(([k, v]) => [k, typeof v === "number" ? String(v).replace(".", ",") : v]))
  )
  const [preview, setPreview] = useState<CustomFieldValues>({})
  const locked = !!row && row.usageCount > 0
  const hasOptions = OPTION_TYPES.includes(type)
  const keys = CONFIG_KEYS[type]

  const changeType = (next: FieldType) => {
    setType(next)
    // Options and rules belong to a type; leftovers never block saving.
    setConfig({})
    setPreview({})
    if (!OPTION_TYPES.includes(next)) setOptions([])
    else if (!options.length) setOptions([newOption(0), newOption(1)])
  }
  const rule = (key: string, value: string | boolean) => setConfig((c) => ({ ...c, [key]: value }))
  const move = (index: number, by: -1 | 1) => {
    const next = [...options]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    setOptions(next)
  }

  const parsedConfig = () =>
    Object.fromEntries(
      Object.entries(config).flatMap(([key, value]) => {
        if (!keys.includes(key) || value === "" || value === false) return []
        const numeric = NUMBER_RULES.some(([k]) => k === key)
        const parsed = numeric ? parseDecimal(String(value)) : value
        return parsed === null ? [] : [[key, parsed]]
      })
    )

  const submit = () => {
    if (!label.trim()) return toast("Nome é obrigatório", "error")
    if (hasOptions && !options.length) return toast("Adicione ao menos uma opção", "error")
    if (hasOptions && options.some((o) => !o.label.trim())) return toast("Informe o nome de todas as opções", "error")
    const input = {
      entity,
      type,
      label: label.trim(),
      helpText: helpText.trim(),
      required,
      showInList,
      status,
      options: hasOptions ? options : [],
      config: parsedConfig(),
    }
    save.mutate(row ? [row.id, input] : [input], {
      onSuccess: () => {
        toast(row ? "Propriedade atualizada" : "Propriedade criada")
        onClose()
      },
      onError: (err) => toast(errorMessage(err), "error"),
    })
  }

  const definition: CustomFieldDef = {
    id: "preview",
    entity,
    type,
    label: label || "Nome da propriedade",
    helpText,
    required,
    options: options.map((o, i) => ({ ...o, label: o.label || `Opção ${i + 1}` })),
    config: parsedConfig() as CustomFieldDef["config"],
    position: 0,
    showInList,
    status,
  }

  return (
    <SheetModal visible title={row ? "Editar Propriedade" : "Nova Propriedade"} onClose={onClose} applyLabel="Salvar" applyLoading={save.isPending} onApply={submit}>
      <PickerField
        label="Aplica-se a"
        options={Object.entries(ENTITY_LABELS).map(([id, name]) => ({ id, name }))}
        value={[entity]}
        onChange={(ids) => ids[0] && setEntity(ids[0] as "PROJECT" | "TASK")}
        disabled={locked}
      />
      <PickerField
        label="Tipo"
        options={Object.entries(FIELD_TYPE_LABELS).map(([id, name]) => ({ id, name }))}
        value={[type]}
        onChange={(ids) => ids[0] && ids[0] !== type && changeType(ids[0] as FieldType)}
        disabled={locked}
      />
      {locked ? <FieldMessage text={`Tipo e entidade não podem mudar: há valor em ${row.usageCount} registro(s).`} /> : null}
      <TextField label="Nome da propriedade" value={label} onChangeText={setLabel} placeholder="Ex.: Centro de custo" maxLength={80} required />
      <TextField label="Texto de ajuda (opcional)" value={helpText} onChangeText={setHelpText} placeholder="Exibido abaixo do campo no formulário" maxLength={300} />

      {hasOptions ? (
        <View style={{ gap: spacing.sm }}>
          <SectionTitle>Opções</SectionTitle>
          {options.map((option, i) => (
            <Card key={option.id}>
              <Row>
                <View style={{ flex: 1 }}>
                  <TextField
                    value={option.label}
                    placeholder={`Opção ${i + 1}`}
                    onChangeText={(t) => setOptions(options.map((o) => (o.id === option.id ? { ...o, label: t } : o)))}
                  />
                </View>
                {i ? <IconButton icon="arrow-up" label={`Subir opção ${i + 1}`} onPress={() => move(i, -1)} /> : null}
                {i < options.length - 1 ? <IconButton icon="arrow-down" label={`Descer opção ${i + 1}`} onPress={() => move(i, 1)} /> : null}
                <IconButton icon="trash-outline" label={`Remover opção ${i + 1}`} onPress={() => setOptions(options.filter((o) => o.id !== option.id))} />
              </Row>
              <ColorField label="Cor" value={option.color || "#6366f1"} onChange={(color) => setOptions(options.map((o) => (o.id === option.id ? { ...o, color } : o)))} />
            </Card>
          ))}
          <Button title="Adicionar opção" compact variant="secondary" icon="add" onPress={() => setOptions([...options, newOption(options.length)])} />
        </View>
      ) : null}

      {keys.length ? (
        <View style={{ gap: spacing.sm }}>
          <SectionTitle>Validações</SectionTitle>
          <Muted>Regras aplicadas ao preencher o campo nos formulários. Deixe em branco para não limitar.</Muted>
          {keys.includes("placeholder") ? (
            <TextField label="Texto de exemplo (placeholder)" value={String(config.placeholder ?? "")} onChangeText={(t) => rule("placeholder", t)} />
          ) : null}
          {NUMBER_RULES.filter(([key]) => keys.includes(key)).map(([key, name]) => (
            <TextField
              key={key}
              label={name}
              value={String(config[key] ?? "")}
              onChangeText={(t) => rule(key, t)}
              keyboardType="decimal-pad"
              placeholder="Sem limite"
            />
          ))}
          {keys.includes("minDate") ? <DateField label="Data mínima" value={String(config.minDate ?? "")} onChange={(v) => rule("minDate", v)} /> : null}
          {keys.includes("maxDate") ? <DateField label="Data máxima" value={String(config.maxDate ?? "")} onChange={(v) => rule("maxDate", v)} /> : null}
          {keys.includes("minTime") ? <TimeField label="Hora mínima" value={String(config.minTime ?? "")} onChange={(v) => rule("minTime", v)} /> : null}
          {keys.includes("maxTime") ? <TimeField label="Hora máxima" value={String(config.maxTime ?? "")} onChange={(v) => rule("maxTime", v)} /> : null}
          {keys.includes("integer") ? <SwitchRow label="Somente números inteiros" value={config.integer === true} onChange={(v) => rule("integer", v)} /> : null}
        </View>
      ) : null}

      <SwitchRow label="Obrigatório" value={required} onChange={setRequired} />
      <SwitchRow label="Coluna na listagem" value={showInList} onChange={setShowInList} />
      <SwitchRow label="Ativo" value={status} onChange={setStatus} />

      <SectionTitle>Pré-visualização</SectionTitle>
      <Card>
        <CustomFieldInputs
          defs={[definition]}
          values={preview}
          users={users}
          onChange={(id, value) => setPreview((v) => ({ ...v, [id]: value }))}
        />
      </Card>
    </SheetModal>
  )
}
