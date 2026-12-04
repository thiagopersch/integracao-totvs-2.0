"use client"

import { useState } from "react"
import Autocomplete from "@mui/material/Autocomplete"
import Chip from "@mui/material/Chip"
import TextField from "@mui/material/TextField"
import { FieldDescription, FieldError, floatingTextFieldProps, useFloatingLabel } from "@/components/ui/field"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface EmailListInputProps {
  id?: string
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  invalid?: boolean
}

/** Chips of e-mail addresses — Enter, comma, semicolon, space or blur adds what was typed (pasting a list works too). */
export function EmailListInput({ id, value, onChange, placeholder, invalid }: EmailListInputProps) {
  const floating = useFloatingLabel(id)
  const [draft, setDraft] = useState("")
  const [error, setError] = useState<string | null>(null)

  function commit(text: string) {
    const parts = text
      .split(/[\s,;]+/)
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean)
    if (parts.length === 0) return
    const bad = parts.filter((p) => !EMAIL_RE.test(p))
    const good = parts.filter((p) => EMAIL_RE.test(p) && !value.includes(p))
    if (good.length) onChange([...value, ...new Set(good)])
    setError(bad.length ? `E-mail inválido: ${bad.join(", ")}` : null)
    setDraft(bad.join(" "))
  }

  return (
    <div className="space-y-1">
      <Autocomplete
        id={id ?? floating?.id}
        multiple
        freeSolo
        disableClearable
        options={[] as string[]}
        value={value}
        inputValue={draft}
        // Only typing changes the draft: MUI's "reset"/"blur" would wipe the invalid text kept for fixing.
        onInputChange={(_event, text, reason) => {
          // trimStart: a lone space + Enter would otherwise become a blank chip (freeSolo).
          if (reason === "input") setDraft(text.trimStart())
        }}
        // Reached only by removing chips (the × or Backspace on an empty input).
        onChange={(_event, next) => onChange(next)}
        onKeyDown={(e) => {
          if (["Enter", ",", ";", " ", "Tab"].includes(e.key) && draft.trim()) {
            e.preventDefault()
            ;(e as typeof e & { defaultMuiPrevented?: boolean }).defaultMuiPrevented = true
            commit(draft)
          }
        }}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text")
          if (/[\s,;]/.test(text)) {
            e.preventDefault()
            commit(`${draft} ${text}`)
          }
        }}
        onBlur={() => draft.trim() && commit(draft)}
        size="small"
        className="w-full"
        renderValue={(emails, getItemProps) =>
          emails.map((email, index) => {
            const { key, ...itemProps } = getItemProps({ index })
            return <Chip key={key} label={email} size="small" variant="outlined" {...itemProps} />
          })
        }
        renderInput={(params) => (
          <TextField
            {...params}
            {...floatingTextFieldProps(floating)}
            slotProps={{
              ...params.slotProps,
              ...floatingTextFieldProps(floating, params.slotProps.inputLabel).slotProps,
            }}
            placeholder={value.length ? undefined : placeholder}
            error={invalid || Boolean(error)}
          />
        )}
      />
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        <FieldDescription>
          Pressione Enter, vírgula ou espaço para adicionar. É possível colar uma lista.
        </FieldDescription>
      )}
    </div>
  )
}
