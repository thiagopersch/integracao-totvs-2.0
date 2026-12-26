"use client"

import Autocomplete from "@mui/material/Autocomplete"
import TextField from "@mui/material/TextField"

import { floatingTextFieldProps, useFloatingLabel } from "@/components/ui/field"

/** Text field that completes from known values and still takes a new one. */
export function FreeAutocomplete({
  id,
  value,
  onValueChange,
  options,
  placeholder,
  maxLength,
  "aria-invalid": invalid,
}: {
  id: string
  value: string
  onValueChange: (value: string) => void
  options: string[]
  placeholder?: string
  maxLength?: number
  "aria-invalid"?: boolean
}) {
  const floating = useFloatingLabel(id)
  return (
    <Autocomplete
      freeSolo
      autoHighlight={false}
      className="w-full"
      id={id}
      options={options}
      inputValue={value}
      onInputChange={(_event, next) => onValueChange(next)}
      openText="Abrir"
      clearText="Limpar"
      size="small"
      renderInput={(params) => (
        <TextField
          {...params}
          {...floatingTextFieldProps(floating)}
          placeholder={placeholder}
          error={invalid === true}
          slotProps={{
            ...params.slotProps,
            ...floatingTextFieldProps(floating, params.slotProps.inputLabel).slotProps,
            htmlInput: { ...params.slotProps.htmlInput, maxLength },
          }}
        />
      )}
    />
  )
}
