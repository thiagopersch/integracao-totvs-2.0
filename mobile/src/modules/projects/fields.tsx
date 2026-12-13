/**
 * Propriedades (custom fields) of projects and tasks: the input of each type, as in the web form, and
 * how a stored value reads. The server validates every value against the definition.
 */
import { View } from "react-native"

import { DateField, TimeField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { SwitchRow, TextField } from "@/components/ui"
import { formatCurrency, formatDate, formatNumber } from "@/lib/format"
import { spacing } from "@/theme/theme"

export const FIELD_TYPE_LABELS = {
  TEXT: "Texto curto",
  LONG_TEXT: "Texto longo",
  NUMBER: "Número",
  CURRENCY: "Moeda (R$)",
  DATE: "Data",
  SELECT: "Seleção única",
  MULTISELECT: "Seleção múltipla",
  BOOLEAN: "Sim/Não",
  USER: "Usuário",
  URL: "Link (URL)",
  CHECKBOX: "Checkbox (único)",
  CHECKBOX_GROUP: "Grupo de checkboxes",
  DATETIME: "Data e hora",
  TIME: "Hora",
} as const

export type FieldType = keyof typeof FIELD_TYPE_LABELS
export const OPTION_TYPES: FieldType[] = ["SELECT", "MULTISELECT", "CHECKBOX_GROUP"]
/** Types the web filter panels offer. */
export const FILTERABLE_TYPES: FieldType[] = ["SELECT", "MULTISELECT", "CHECKBOX_GROUP", "BOOLEAN", "CHECKBOX", "USER", "TEXT"]

export type FieldOption = { id: string; label: string; color?: string | null }
export type CustomFieldDef = {
  id: string
  entity: "PROJECT" | "TASK"
  label: string
  type: FieldType
  helpText?: string | null
  required: boolean
  options: FieldOption[] | null
  config?: Record<string, string | number | boolean> | null
  position: number
  showInList: boolean
  status: boolean
}
export type CustomFieldValue = string | number | boolean | string[] | null
export type CustomFieldValues = Record<string, CustomFieldValue>

export const isEmptyValue = (value: unknown) =>
  value === null ||
  value === undefined ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0)

export function formatFieldValue(def: CustomFieldDef, value: CustomFieldValue | undefined, users: { id: string; name: string }[]) {
  if (isEmptyValue(value)) return ""
  const label = (id: string) => def.options?.find((o) => o.id === id)?.label
  switch (def.type) {
    case "NUMBER":
      return formatNumber(Number(value), 2)
    case "CURRENCY":
      return formatCurrency(Number(value))
    case "DATE":
      return formatDate(String(value))
    case "DATETIME": {
      const [date, time] = String(value).split("T")
      return `${formatDate(date)} ${time ?? ""}`.trim()
    }
    case "SELECT":
      return label(String(value)) ?? ""
    case "MULTISELECT":
    case "CHECKBOX_GROUP":
      return (Array.isArray(value) ? value : []).map(label).filter(Boolean).join(", ")
    case "BOOLEAN":
    case "CHECKBOX":
      return value ? "Sim" : "Não"
    case "USER":
      return users.find((u) => u.id === value)?.name ?? ""
    default:
      return String(value)
  }
}

/** The options a filter offers for one definition. */
export function filterOptions(def: CustomFieldDef, users: { id: string; name: string }[]) {
  if (def.type === "BOOLEAN" || def.type === "CHECKBOX") return [{ id: "true", name: "Sim" }, { id: "false", name: "Não" }]
  if (def.type === "USER") return users.map((u) => ({ id: u.id, name: u.name }))
  return (def.options ?? []).map((o) => ({ id: o.id, name: o.label, color: o.color ?? undefined }))
}

export function CustomFieldInputs({
  defs,
  values,
  users,
  errors,
  onChange,
}: {
  defs: CustomFieldDef[]
  values: CustomFieldValues
  users: { id: string; name: string }[]
  errors?: Record<string, string | undefined>
  onChange: (id: string, value: CustomFieldValue) => void
}) {
  return (
    <View style={{ gap: spacing.lg }}>
      {defs.map((def) => {
        const value = values[def.id]
        const text = value === null || value === undefined ? "" : String(value)
        const common = { label: def.label, required: def.required, error: errors?.[def.id] }
        const hint = def.helpText ?? undefined
        const placeholder = typeof def.config?.placeholder === "string" ? def.config.placeholder : undefined
        const set = (next: CustomFieldValue) => onChange(def.id, next)

        switch (def.type) {
          case "BOOLEAN":
          case "CHECKBOX":
            return <SwitchRow key={def.id} label={def.label} description={hint} value={value === true} onChange={set} />
          case "DATE":
            return <DateField key={def.id} {...common} value={text} onChange={set} hint={hint} />
          case "TIME":
            return <TimeField key={def.id} {...common} value={text} onChange={set} />
          case "DATETIME": {
            const [date = "", time = ""] = text.split("T")
            return (
              <View key={def.id} style={{ gap: spacing.sm }}>
                <DateField {...common} value={date} onChange={(d) => set(d ? `${d}T${time || "00:00"}` : "")} hint={hint} />
                {date ? <TimeField label={`${def.label} (hora)`} value={time} onChange={(t) => set(`${date}T${t}`)} /> : null}
              </View>
            )
          }
          case "SELECT":
          case "USER":
          case "MULTISELECT":
          case "CHECKBOX_GROUP": {
            const multiple = def.type === "MULTISELECT" || def.type === "CHECKBOX_GROUP"
            return (
              <PickerField
                key={def.id}
                {...common}
                hint={hint}
                multiple={multiple}
                clearable={!def.required}
                options={filterOptions(def, users)}
                value={multiple ? (Array.isArray(value) ? value : []) : text ? [text] : []}
                onChange={(ids) => set(multiple ? ids : (ids[0] ?? ""))}
              />
            )
          }
          default: {
            const numeric = def.type === "NUMBER" || def.type === "CURRENCY"
            return (
              <TextField
                key={def.id}
                {...common}
                hint={hint}
                value={numeric ? text.replace(".", ",") : text}
                onChangeText={(t) => set(numeric ? t.replace(",", ".") : t)}
                placeholder={placeholder}
                multiline={def.type === "LONG_TEXT"}
                keyboardType={numeric ? "decimal-pad" : def.type === "URL" ? "url" : "default"}
                autoCapitalize={def.type === "URL" ? "none" : "sentences"}
              />
            )
          }
        }
      })}
    </View>
  )
}
