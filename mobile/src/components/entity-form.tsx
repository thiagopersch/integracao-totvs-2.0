/**
 * Renders a list of FieldDef (src/crud/types.ts) as the app's form fields. Used by the generic
 * registry form and by module screens whose dialogs are plain field lists.
 */
import { View } from "react-native"

import { useOptions } from "@/crud/options"
import type { FieldDef } from "@/crud/types"
import { ImageField } from "@/components/image-field"
import { formatDocument, formatPhone } from "@/lib/masks"
import { spacing } from "@/theme/theme"

import { CodeField } from "./code-field"
import { ColorField } from "./color-field"
import { DateField, TimeField } from "./datetime"
import { PickerField } from "./picker"
import { SectionTitle, SwitchRow, TextField } from "./ui"

export type FormValues = Record<string, unknown>
export type FormErrors = Record<string, string | undefined>

export function EntityFields({
  fields,
  values,
  errors,
  onChange,
  editing,
}: {
  fields: FieldDef[]
  values: FormValues
  errors: FormErrors
  onChange: (key: string, value: unknown) => void
  editing: boolean
}) {
  const visible = fields.filter((f) => (!f.only || (f.only === "edit") === editing) && (f.visible?.(values) ?? true))
  return (
    <View style={{ gap: spacing.lg }}>
      {visible.map((field, index) => (
        <View key={field.key} style={{ gap: spacing.lg }}>
          {field.section && field.section !== visible[index - 1]?.section ? (
            <SectionTitle>{field.section}</SectionTitle>
          ) : null}
          <Field
            field={
              field.labelOf || field.hintOf
                ? { ...field, label: field.labelOf?.(values) ?? field.label, hint: field.hintOf?.(values) ?? field.hint }
                : field
            }
            value={values[field.key]}
            error={errors[field.key]}
            onChange={(v) => onChange(field.key, v)}
            values={values}
          />
        </View>
      ))}
    </View>
  )
}

function Field({
  field,
  value,
  error,
  onChange,
  values,
}: {
  field: FieldDef
  value: unknown
  error?: string
  onChange: (value: unknown) => void
  values: FormValues
}) {
  const text = typeof value === "string" ? value : value === undefined || value === null ? "" : String(value)
  const common = { label: field.label, error, required: field.required }

  switch (field.type) {
    case "switch":
      return (
        <SwitchRow label={field.label} description={field.description ?? field.hint} value={value === true} onChange={onChange} />
      )
    case "color":
      return <ColorField {...common} value={text} onChange={onChange} />
    case "image":
      return (
        <ImageField
          label={field.label}
          value={value}
          onChange={onChange}
          hint={field.hint}
          error={error}
          accept={field.accept}
          maxBytes={field.maxBytes}
        />
      )
    case "code":
      return <CodeField {...common} value={text} onChange={onChange} hint={field.hint} />
    case "date":
      return (
        <DateField
          label={field.label}
          value={text}
          onChange={onChange}
          error={error}
          required={field.required}
          hint={field.hint}
        />
      )
    case "time":
      return (
        <TimeField label={field.label} value={text} onChange={onChange} error={error} required={field.required} />
      )
    case "password":
      return (
        <TextField
          {...common}
          value={text}
          onChangeText={onChange}
          placeholder={field.placeholder}
          hint={field.hint}
          secureTextEntry
          secureToggle
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          textContentType="oneTimeCode"
        />
      )
    case "select":
    case "multiselect":
      return <OptionsField field={field} value={value} error={error} onChange={onChange} values={values} />
    default:
      return (
        <TextField
          {...common}
          value={text}
          onChangeText={(t) =>
            onChange(field.type === "phone" ? formatPhone(t) : field.type === "document" ? formatDocument(t) : t)
          }
          placeholder={field.placeholder}
          hint={field.hint}
          multiline={field.type === "textarea"}
          autoCapitalize={field.type === "email" || field.type === "url" ? "none" : "sentences"}
          autoCorrect={field.type === "text" || field.type === "textarea"}
          keyboardType={
            field.type === "email"
              ? "email-address"
              : field.type === "url"
                ? "url"
                : field.type === "document"
                  ? "number-pad"
              : field.type === "phone"
                ? "phone-pad"
                : field.type === "number"
                  ? "number-pad"
                  : field.type === "money"
                    ? "decimal-pad"
                    : "default"
          }
        />
      )
  }
}

function OptionsField({
  field,
  value,
  error,
  onChange,
  values,
}: {
  field: FieldDef
  value: unknown
  error?: string
  onChange: (value: unknown) => void
  values: FormValues
}) {
  const { filterOptions } = field
  const { options } = useOptions(field.options, filterOptions ? (row) => filterOptions(row, values) : undefined)
  const multiple = field.type === "multiselect"
  const ids = Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : typeof value === "string" && value
      ? [value]
      : []
  return (
    <PickerField
      label={field.counted && ids.length ? `${field.label} (${ids.length})` : field.label}
      required={field.required}
      error={error}
      hint={field.hint}
      multiple={multiple}
      clearable={!field.required}
      options={options}
      value={ids}
      onChange={(next) => onChange(multiple ? next : (next[0] ?? ""))}
    />
  )
}
