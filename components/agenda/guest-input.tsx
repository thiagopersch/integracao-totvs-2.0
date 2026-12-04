"use client"

import { useEffect, useState } from "react"
import Autocomplete from "@mui/material/Autocomplete"
import Chip from "@mui/material/Chip"
import TextField from "@mui/material/TextField"
import { FieldDescription, FieldError, floatingTextFieldProps, useFloatingLabel } from "@/components/ui/field"
import type { Person } from "@/lib/google-calendar/types"
import { agendaFetch } from "./agenda-api"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * People by e-mail: suggestions from the directory and the app's contacts, and any address typed
 * (Enter, comma, space or pasting a list).
 */
export function GuestInput({
  id,
  value,
  onChange,
  placeholder = "Nome ou e-mail",
  hint = "Escolha uma sugestão ou digite o e-mail e pressione Enter.",
  disabled,
}: {
  id?: string
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  hint?: string
  disabled?: boolean
}) {
  const floating = useFloatingLabel(id)
  const [draft, setDraft] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<{ q: string; people: Person[] }>({ q: "", people: [] })
  const q = draft.trim()

  useEffect(() => {
    if (q.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      agendaFetch<Person[]>("people", { q }, controller.signal)
        .then((people) => setFound({ q, people }))
        // Suggestions are optional: a typed address still works.
        .catch(() => {})
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q])

  const options = q.length < 2 ? [] : found.people.filter((person) => !value.includes(person.email))
  const nameOf = (email: string) => found.people.find((person) => person.email === email)?.name

  function commit(text: string) {
    const parts = text
      .split(/[\s,;]+/)
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean)
    const good = parts.filter((part) => EMAIL_RE.test(part))
    const bad = parts.filter((part) => !EMAIL_RE.test(part))
    if (good.length) onChange([...new Set([...value, ...good])])
    setError(bad.length ? `E-mail inválido: ${bad.join(", ")}` : null)
    setDraft(bad.join(" "))
  }

  return (
    <div className="space-y-1">
      <Autocomplete<Person, true, true, true>
        id={id ?? floating?.id}
        multiple
        freeSolo
        disableClearable
        disabled={disabled}
        options={options}
        // The server already filtered by name or e-mail.
        filterOptions={(all) => all}
        getOptionLabel={(option) => (typeof option === "string" ? option : option.email)}
        value={value as unknown as Person[]}
        inputValue={draft}
        onInputChange={(_event, text, reason) => reason === "input" && setDraft(text.trimStart())}
        onChange={(_event, next) => {
          const emails = (next as (Person | string)[]).map((item) => (typeof item === "string" ? item : item.email))
          const typed = emails.filter((email) => EMAIL_RE.test(email.toLowerCase()))
          onChange([...new Set(typed.map((email) => email.toLowerCase()))])
          setDraft("")
          setError(null)
        }}
        onKeyDown={(e) => {
          const typedAddress = ["Enter", ",", ";", " ", "Tab"].includes(e.key) && draft.includes("@")
          const separator = [",", ";"].includes(e.key) && draft.trim()
          if (typedAddress || separator) {
            e.preventDefault()
            ;(e as typeof e & { defaultMuiPrevented?: boolean }).defaultMuiPrevented = true
            commit(draft)
          }
        }}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text")
          if (/[\s,;]/.test(text.trim())) {
            e.preventDefault()
            commit(`${draft} ${text}`)
          }
        }}
        onBlur={() => draft.includes("@") && commit(draft)}
        size="small"
        className="w-full"
        renderOption={({ key, ...props }, option) => (
          <li key={key} {...props}>
            <span className="min-w-0">
              <span className="block truncate">{option.name || option.email}</span>
              {option.name && <span className="block truncate text-xs text-muted-foreground">{option.email}</span>}
            </span>
          </li>
        )}
        renderValue={(emails, getItemProps) =>
          (emails as unknown as string[]).map((email, index) => {
            const { key, ...itemProps } = getItemProps({ index })
            return (
              <Chip
                key={key}
                label={nameOf(email) || email}
                title={email}
                size="small"
                variant="outlined"
                {...itemProps}
              />
            )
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
            error={Boolean(error)}
          />
        )}
      />
      {error ? <FieldError>{error}</FieldError> : <FieldDescription>{hint}</FieldDescription>}
    </div>
  )
}
