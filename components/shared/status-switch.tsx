"use client"

import { Switch } from "@/components/ui/switch"

/** The on/off state of a record: a switch that always says "Ativado" or "Desativado". */
export function StatusSwitch({
  id,
  checked,
  onCheckedChange,
  disabled,
  label,
}: {
  id: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  /** What is being turned on, when "the record itself" is not obvious. */
  label?: string
}) {
  return (
    <label htmlFor={id} className="flex w-fit cursor-pointer items-center gap-2 text-sm">
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
      <span className="font-medium">{checked ? "Ativado" : "Desativado"}</span>
      {label && <span className="text-muted-foreground">· {label}</span>}
    </label>
  )
}
