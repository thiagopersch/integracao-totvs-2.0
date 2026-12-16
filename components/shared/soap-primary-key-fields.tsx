"use client"

import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export type PrimaryKeyField = {
  key: string
  label: string
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}

/** One titled grid of primary-key inputs (a Data Server table's keys, or a process's). */
export function SoapPrimaryKeyFields({ title, fields }: { title: string; fields: PrimaryKeyField[] }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{title}</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {fields.map((field) => (
          <Field key={field.key}>
            <FieldLabel htmlFor={`pk-${field.key}`} title={field.label}>
              {field.label}
            </FieldLabel>
            <Input
              id={`pk-${field.key}`}
              value={field.value}
              disabled={field.disabled}
              onChange={(e) => field.onChange(e.target.value)}
            />
          </Field>
        ))}
      </div>
    </div>
  )
}
