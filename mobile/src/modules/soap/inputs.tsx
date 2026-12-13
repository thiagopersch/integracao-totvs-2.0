/** One GetSchema field as the input that only accepts what TOTVS accepts for its type. */
import { PickerField } from "@/components/picker"
import { TextField } from "@/components/ui"

import type { InputKind } from "./types"

function sanitize(kind: InputKind, raw: string): string {
  if (kind === "integer") return `${raw.trimStart().startsWith("-") ? "-" : ""}${raw.replace(/\D/g, "")}`
  if (kind === "decimal") {
    const [whole, ...rest] = raw.replace(/,/g, ".").replace(/[^\d.]/g, "").split(".")
    return `${raw.trimStart().startsWith("-") ? "-" : ""}${whole}${rest.length ? `.${rest.join("")}` : ""}`
  }
  return raw
}

const PLACEHOLDER: Partial<Record<InputKind, string>> = {
  datetime: "AAAA-MM-DDTHH:MM:SS",
  date: "AAAA-MM-DD",
  time: "HH:MM:SS",
  binary: "Conteúdo em Base64",
}

export function TypedInput({
  label,
  kind,
  value,
  onChange,
  readOnly,
}: {
  label: string
  kind: InputKind
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  if (!readOnly && (kind === "flag" || kind === "boolean")) {
    const options =
      kind === "flag"
        ? [{ id: "T", name: "T — Sim" }, { id: "F", name: "F — Não" }]
        : [{ id: "true", name: "Sim" }, { id: "false", name: "Não" }]
    return <PickerField label={label} clearable options={options} value={value ? [value] : []} onChange={(ids) => onChange(ids[0] ?? "")} />
  }
  return (
    <TextField
      label={label}
      value={value}
      editable={!readOnly}
      placeholder={PLACEHOLDER[kind]}
      keyboardType={kind === "integer" || kind === "decimal" ? "numbers-and-punctuation" : "default"}
      multiline={kind === "longText" || kind === "binary"}
      autoCorrect={false}
      autoCapitalize="none"
      onChangeText={(text) => onChange(sanitize(kind, text))}
    />
  )
}
