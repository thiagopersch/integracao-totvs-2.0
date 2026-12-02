"use client"

import { useMemo } from "react"

import { ColorBadge } from "@/components/shared/color-badge"
import { Combobox, type ComboboxItem } from "@/components/ui/combobox"
import { MultiSelect } from "@/components/ui/multi-select"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export interface ClientSelectOption {
  id: string
  name: string
  color: string
}

/** Internal value of the leading "no client" option; the public value for it is always "". */
const NONE = "__none__"

interface ClientSelectProps {
  clients: ClientSelectOption[]
  /** Selected client id, or "" for none. */
  value: string
  onValueChange: (value: string) => void
  invalid?: boolean
  disabled?: boolean
  id?: string
  className?: string
  placeholder?: string
  size?: "sm" | "default"
  /** Adds a leading option meaning "no client" (e.g. "Todos", "Nenhum cliente"); selecting it yields "". */
  emptyLabel?: string
  /** Search box in the list (recommended for long client lists). Default: plain select. */
  searchable?: boolean
  searchPlaceholder?: string
  emptyText?: string
}

/**
 * The one client picker of the app: each option is a badge in the client's color and the selected
 * value stays shown as that colored badge (also while the field is closed).
 */
export function ClientSelect({
  clients,
  value,
  onValueChange,
  invalid,
  disabled,
  id,
  className,
  placeholder = "Selecione um cliente",
  size = "default",
  emptyLabel,
  searchable = false,
  searchPlaceholder = "Buscar cliente...",
  emptyText = "Nenhum cliente encontrado.",
}: ClientSelectProps) {
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const current = value || (emptyLabel ? NONE : "")
  const change = (next: string | null) => onValueChange(!next || next === NONE ? "" : next)

  if (searchable) {
    const items: ComboboxItem[] = [
      ...(emptyLabel ? [{ value: NONE, label: emptyLabel }] : []),
      ...clients.map((c) => ({ value: c.id, label: c.name })),
    ]
    const badge = (item: ComboboxItem) => {
      const client = clientById.get(item.value)
      return client ? <ColorBadge label={client.name} color={client.color} solid className="max-w-full" /> : <span>{item.label}</span>
    }
    return (
      <Combobox
        id={id}
        className={className}
        items={items}
        value={current}
        onValueChange={change}
        renderItem={badge}
        renderValue={badge}
        placeholder={emptyLabel ?? placeholder}
        searchPlaceholder={searchPlaceholder}
        emptyText={emptyText}
        disabled={disabled}
        aria-invalid={invalid}
      />
    )
  }

  const emptyNode = emptyLabel ?? placeholder
  return (
    <Select
      items={[...(emptyLabel ? [{ value: NONE, label: emptyLabel }] : []), ...clients.map((c) => ({ value: c.id, label: c.name }))]}
      value={current || null}
      onValueChange={change}
      disabled={disabled}
    >
      <SelectTrigger id={id} size={size} className={className ?? "w-full"} aria-invalid={invalid}>
        <SelectValue placeholder={emptyNode}>
          {(selected: string) => {
            const client = clientById.get(selected)
            return client ? <ColorBadge label={client.name} color={client.color} solid className="max-w-full" /> : emptyNode
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {emptyLabel && <SelectItem value={NONE}>{emptyLabel}</SelectItem>}
        {clients.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            <ColorBadge label={c.name} color={c.color} solid className="max-w-full" />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

interface ClientMultiSelectProps {
  clients: ClientSelectOption[]
  value: string[]
  onValueChange: (value: string[]) => void
  placeholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
  maxVisible?: number
}

/** Multi-client picker: options and the selected chips carry each client's color. */
export function ClientMultiSelect({ clients, value, onValueChange, ...rest }: ClientMultiSelectProps) {
  const items = useMemo(() => clients.map((c) => ({ value: c.id, label: c.name, color: c.color })), [clients])
  return <MultiSelect items={items} value={value} onValueChange={onValueChange} {...rest} />
}
