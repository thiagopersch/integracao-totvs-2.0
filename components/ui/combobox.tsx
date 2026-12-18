"use client"

import * as React from "react"
import Autocomplete from "@mui/material/Autocomplete"
import TextField from "@mui/material/TextField"
import { Check } from "lucide-react"

import { useAutoSelectSingle } from "@/hooks/use-auto-select-single"
import { cn } from "@/lib/utils"
import { floatingTextFieldProps, useFloatingLabel } from "@/components/ui/field"
import { OverflowTooltip } from "@/components/ui/overflow-tooltip"
import { VirtualListbox, VIRTUALIZE_OPTIONS_AT } from "@/components/ui/virtual-listbox"

export interface ComboboxItem {
  value: string
  label: string
  /** Optional group heading; options with the same `group` are listed together under it. */
  group?: string
}

interface ComboboxProps {
  items: ComboboxItem[]
  value: string | null | undefined
  onValueChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
  /** Custom content for an item, used in the list (e.g. a colored badge). Search still matches `label`. */
  renderItem?: (item: ComboboxItem) => React.ReactNode
  /**
   * Custom content for the selected value while the list is closed (e.g. a colored badge). While the
   * list is open the input shows plain text again so the user can search.
   */
  renderValue?: (item: ComboboxItem) => React.ReactNode
  "aria-invalid"?: boolean
  id?: string
}

/** Searchable single select (MUI Autocomplete). Lists over 100 options are virtualized. */
export function Combobox({
  items,
  value,
  onValueChange,
  placeholder = "Selecione...",
  emptyText = "Nenhum resultado encontrado.",
  disabled,
  className,
  renderItem,
  renderValue,
  id,
  ...props
}: ComboboxProps) {
  // Upstream lists (e.g. a TOTVS report/TBC listing) can legitimately repeat a `value` — dedupe so
  // React never sees two children with the same key, which corrupts selection/rendering.
  const options = React.useMemo(() => {
    const seen = new Set<string>()
    const unique = items.filter((item) => {
      if (seen.has(item.value)) return false
      seen.add(item.value)
      return true
    })
    if (!unique.some((item) => item.group)) return unique
    // MUI renders a heading each time the group changes, so same-group items must be adjacent
    // (first appearance of a group decides its position; order inside a group is kept).
    const order = new Map<string, number>()
    for (const item of unique) if (!order.has(item.group ?? "")) order.set(item.group ?? "", order.size)
    return unique
      .map((item, index) => ({ item, index }))
      .sort((a, b) => order.get(a.item.group ?? "")! - order.get(b.item.group ?? "")! || a.index - b.index)
      .map(({ item }) => item)
  }, [items])
  const grouped = options.some((item) => item.group)
  const selected = React.useMemo(() => options.find((item) => item.value === value) ?? null, [options, value])
  const virtualize = options.length > VIRTUALIZE_OPTIONS_AT
  const floating = useFloatingLabel(id)
  const [open, setOpen] = React.useState(false)
  // Whoever clears the field with "X" wants it empty: stop filling it.
  const [cleared, setCleared] = React.useState(false)
  useAutoSelectSingle({
    enabled: floating?.variant === "filled" && !disabled && !cleared,
    value,
    options: options.map((item) => item.value),
    onSelect: onValueChange,
  })
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  // The badge replaces the input text only while closed; opening the list brings the text back for searching.
  const valueNode = renderValue && selected && !open ? renderValue(selected) : null

  return (
    <Autocomplete
      id={id ?? floating?.id}
      className={cn("w-full", className)}
      options={options}
      value={selected}
      disabled={disabled}
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      onChange={(_event, next) => {
        setCleared(!next)
        onValueChange(next?.value ?? "")
      }}
      groupBy={grouped ? (option) => option.group ?? "" : undefined}
      renderGroup={
        grouped
          ? (group) => (
              <li key={group.key}>
                {group.group && <div className="sticky top-0 z-1 bg-popover px-3 py-1.5 text-xs font-semibold text-muted-foreground">{group.group}</div>}
                <ul className="p-0">{group.children}</ul>
              </li>
            )
          : undefined
      }
      getOptionLabel={(option) => option.label}
      isOptionEqualToValue={(a, b) => a.value === b.value}
      noOptionsText={emptyText}
      openText="Abrir"
      closeText="Fechar"
      clearText="Limpar"
      autoHighlight
      size="small"
      slots={virtualize ? { listbox: VirtualListbox as React.JSXElementConstructor<React.HTMLAttributes<HTMLElement>> } : undefined}
      renderOption={({ key, ...optionProps }, option, { selected: isSelected }) => (
        <li key={key} {...optionProps} className={cn(optionProps.className, "flex items-center gap-2 text-sm", option.group && "pl-5")}>
          <Check className={cn("size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")} />
          <OverflowTooltip title={option.label}>{renderItem ? renderItem(option) : option.label}</OverflowTooltip>
        </li>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          {...floatingTextFieldProps(floating)}
          placeholder={placeholder}
          error={props["aria-invalid"] === true}
          slotProps={{
            ...params.slotProps,
            ...floatingTextFieldProps(floating, params.slotProps.inputLabel).slotProps,
            input: {
              ...params.slotProps.input,
              ...(valueNode
                ? {
                    startAdornment: (
                      <span
                        className="mr-1 flex min-w-0 max-w-[calc(100%-3.5rem)] cursor-pointer items-center overflow-hidden"
                        onMouseDown={(event) => {
                          // Behave like the rest of the field: a click anywhere opens the list.
                          event.preventDefault()
                          if (disabled) return
                          inputRef.current?.focus()
                          setOpen(true)
                        }}
                      >
                        {valueNode}
                      </span>
                    ),
                  }
                : {}),
            },
            htmlInput: {
              ...params.slotProps.htmlInput,
              "aria-invalid": props["aria-invalid"],
              ref: (node: HTMLInputElement | null) => {
                inputRef.current = node
                const forwarded = (params.slotProps.htmlInput as { ref?: React.Ref<HTMLInputElement> }).ref
                if (typeof forwarded === "function") forwarded(node)
                else if (forwarded) (forwarded as React.MutableRefObject<HTMLInputElement | null>).current = node
              },
              // The badge stands in for the text: keep the (identical) text and caret invisible beneath it.
              ...(valueNode ? { style: { color: "transparent", caretColor: "transparent" } } : {}),
            },
          }}
          sx={floating ? undefined : { "& .MuiInputBase-root": { minHeight: 36, py: "0 !important" } }}
        />
      )}
    />
  )
}
