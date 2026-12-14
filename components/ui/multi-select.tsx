"use client"

import * as React from "react"
import Autocomplete from "@mui/material/Autocomplete"
import Box from "@mui/material/Box"
import ListSubheader from "@mui/material/ListSubheader"
import TextField from "@mui/material/TextField"
import Chip from "@mui/material/Chip"
import IconButton from "@mui/material/IconButton"
import { ChevronDown, ChevronRight } from "lucide-react"

import { useAppTheme } from "@/hooks/use-app-theme"
import { cn } from "@/lib/utils"
import { buildCodeTree, type CodeTreeRow } from "@/lib/code-tree"
import { floatingTextFieldProps, useFloatingLabel } from "@/components/ui/field"
import { getBadgeTextColor } from "@/lib/colors"
import { Checkbox } from "@/components/ui/checkbox"
import { VirtualListbox, VIRTUALIZE_OPTIONS_AT } from "@/components/ui/virtual-listbox"
import { OverflowTooltip } from "@/components/ui/overflow-tooltip"

export interface MultiSelectItem {
  value: string
  label: string
  /** Overrides how the item renders in the dropdown list; `label` still drives search and the chip text. */
  render?: React.ReactNode
  /** Tints the dropdown item and the selected chip like `ColorBadge` (e.g. a tag's color). Ignored when `render` is set. */
  color?: string
  /** Dropdown section heading the item is listed under (e.g. a requester's client). */
  group?: string
  /** Dotted code (`RB.FV.001`) the `tree` mode nests the item by. */
  code?: string
}

/** A dropdown option; `row` is only set on the tree rows, never on the selected values. */
type Option = MultiSelectItem & { row?: CodeTreeRow }

function colorChipStyle(color: string, isDarkTheme: boolean): React.CSSProperties {
  return { backgroundColor: `${color}22`, borderColor: color, color: getBadgeTextColor(color, isDarkTheme), borderWidth: 1, borderStyle: "solid" }
}

/** The "Selecionar todos" row. It is an option only in the list: it never reaches `value`. */
const SELECT_ALL: MultiSelectItem = { value: "__select-all__", label: "Selecionar todos" }

function matching<T extends MultiSelectItem>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  return q ? items.filter((item) => `${item.label} ${item.group ?? ""}`.toLowerCase().includes(q)) : items
}

interface MultiSelectProps {
  items: MultiSelectItem[]
  value: string[]
  onValueChange: (value: string[]) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
  /** Selected chips shown before collapsing the rest into a "+N" chip; all shown when unset. */
  maxVisible?: number
  /** Adds a "Selecionar todos" row on top; with a search typed it acts on the matching items only. */
  selectAll?: boolean
  selectAllLabel?: string
  /** Nests the options by the common start of their `code`; ticking a group ticks everything under it. */
  tree?: boolean
  "aria-invalid"?: boolean
  id?: string
}

/** Searchable multi select with chips (MUI Autocomplete `multiple`). Big ungrouped lists are virtualized. */
export function MultiSelect({
  items,
  value,
  onValueChange,
  placeholder = "Selecione...",
  emptyText = "Nenhum resultado encontrado.",
  disabled,
  className,
  maxVisible,
  selectAll,
  selectAllLabel = SELECT_ALL.label,
  tree,
  id,
  ...props
}: MultiSelectProps) {
  const { resolvedTheme } = useAppTheme()
  const floating = useFloatingLabel(id)
  const isDarkTheme = resolvedTheme === "dark"
  const byValue = React.useMemo(() => new Map(items.map((item) => [item.value, item])), [items])
  const selected = React.useMemo(() => value.map((v) => byValue.get(v)).filter((x): x is MultiSelectItem => Boolean(x)), [value, byValue])
  // Grouped options must stay contiguous for MUI's groupBy; sort is stable so order within a group is kept.
  const hasGroups = !tree && items.some((item) => item.group)
  const options = React.useMemo<Option[]>(() => {
    if (tree) {
      return buildCodeTree(items.map((item) => ({ value: item.value, label: item.label, code: item.code ?? "" }))).map((row) => ({
        ...(byValue.get(row.value) ?? { value: row.value, label: row.label }),
        row,
      }))
    }
    return hasGroups ? [...items].sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "")) : items
  }, [items, hasGroups, tree, byValue])
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(new Set())
  const virtualize = !hasGroups && options.length > VIRTUALIZE_OPTIONS_AT

  const [query, setQuery] = React.useState("")
  const visible = selectAll ? matching(items, query) : []
  const checkedValues = new Set(value)
  const checkedCount = visible.filter((item) => checkedValues.has(item.value)).length
  const allChecked = visible.length > 0 && checkedCount === visible.length

  function toggle(values: string[]) {
    const targets = new Set(values)
    const all = values.every((v) => checkedValues.has(v))
    onValueChange(all ? value.filter((v) => !targets.has(v)) : [...new Set([...value, ...targets])])
  }

  /** What ticking a group row acts on: with a search typed, only the matching items under it. */
  const matched = tree && query.trim() ? new Set(matching(items, query).map((item) => item.value)) : null
  const targetsOf = (row: CodeTreeRow) => (matched ? row.leaves.filter((v) => matched.has(v)) : row.leaves)

  /** Tree list: a search keeps the matches and the rows above them; otherwise collapsed branches hide. */
  function treeRows(opts: Option[], input: string) {
    if (!input.trim()) return opts.filter((o) => !o.row?.parents.some((p) => collapsed.has(p)))
    const found = matching(opts, input)
    const keep = new Set(found.flatMap((o) => [o.value, ...(o.row?.parents ?? [])]))
    return opts.filter((o) => keep.has(o.value))
  }

  function toggleCollapsed(key: string) {
    setCollapsed((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }

  return (
    <Autocomplete<Option, true>
      id={id ?? floating?.id}
      multiple
      disableCloseOnSelect
      className={cn("w-full", className)}
      options={options}
      value={selected}
      disabled={disabled}
      onChange={(_event, next, _reason, details) => {
        if (next.some((item) => item.value === SELECT_ALL.value)) return toggle(visible.map((item) => item.value))
        const row = details?.option.row
        if (row && (row.virtual || row.leaves.length > 1)) return toggle(targetsOf(row))
        onValueChange(next.map((item) => item.value))
      }}
      onInputChange={(_event, input) => setQuery(input)}
      getOptionLabel={(option) => option.label}
      isOptionEqualToValue={(a, b) => a.value === b.value}
      groupBy={hasGroups ? (option) => option.group ?? "" : undefined}
      filterOptions={(opts, state) => {
        const found = tree ? treeRows(opts, state.inputValue) : matching(opts, state.inputValue)
        return selectAll && found.length > 0 ? [{ ...SELECT_ALL, label: selectAllLabel }, ...found] : found
      }}
      // Same markup as MUI's own group, minus the heading on the ungrouped "Selecionar todos" row.
      renderGroup={({ key, group, children }) => (
        <li key={key}>
          {group && (
            <ListSubheader component="div" sx={{ top: -8 }}>
              {group}
            </ListSubheader>
          )}
          <Box component="ul" sx={{ p: 0, "& .MuiAutocomplete-option": { pl: group ? 3 : undefined } }}>
            {children}
          </Box>
        </li>
      )}
      noOptionsText={emptyText}
      // MUI's limit is dropped while focused; "Selecionar todos" collapses the chips itself (below).
      limitTags={selectAll ? -1 : maxVisible}
      getLimitTagsText={(more) => `+${more}`}
      size="small"
      slots={virtualize ? { listbox: VirtualListbox as React.JSXElementConstructor<React.HTMLAttributes<HTMLElement>> } : undefined}
      renderOption={({ key, ...optionProps }, option, { selected: isSelected }) => {
        const row = option.row
        const isAll = option.value === SELECT_ALL.value
        const isGroup = !!row && (row.virtual || row.leaves.length > 1)
        const targets = isGroup ? targetsOf(row) : []
        const ticked = targets.filter((v) => checkedValues.has(v)).length
        const checked = isAll ? allChecked : isGroup ? targets.length > 0 && ticked === targets.length : isSelected
        const partial = isAll ? checkedCount > 0 && !allChecked : ticked > 0 && ticked < targets.length
        const open = !!query.trim() || !collapsed.has(option.value)
        return (
          <li key={key} {...optionProps} className={cn(optionProps.className, "flex items-center gap-2 text-sm")} style={row ? { paddingLeft: 8 + row.depth * 24 } : undefined}>
            {row &&
              (isGroup ? (
                <IconButton
                  size="small"
                  tabIndex={-1}
                  aria-label={open ? `Recolher ${option.label}` : `Expandir ${option.label}`}
                  disabled={!!query.trim()}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggleCollapsed(option.value)
                  }}
                  sx={{ p: 0.25 }}
                >
                  {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </IconButton>
              ) : (
                <span className="w-5 shrink-0" />
              ))}
            <Checkbox checked={checked} indeterminate={partial && !checked} className="pointer-events-none" tabIndex={-1} />
            {option.render ?? (option.color ? <Chip label={option.label} size="small" style={colorChipStyle(option.color, isDarkTheme)} /> : <OverflowTooltip title={option.label}>{option.label}</OverflowTooltip>)}
          </li>
        )
      }}
      renderValue={(tags, getItemProps) => {
        // Hundreds of selected chips would push the list off screen, so they stay collapsed even when open.
        const limit = selectAll && maxVisible ? maxVisible : tags.length
        const chips = tags.slice(0, limit).map((option, index) => {
          const { key, ...itemProps } = getItemProps({ index })
          return <Chip key={key} label={option.label} size="small" {...itemProps} style={option.color ? colorChipStyle(option.color, isDarkTheme) : undefined} />
        })
        const more = tags.length - limit
        return more > 0 ? [...chips, <Chip key="more" label={`+${more}`} size="small" />] : chips
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          {...floatingTextFieldProps(floating)}
          slotProps={{ ...params.slotProps, ...floatingTextFieldProps(floating, params.slotProps.inputLabel).slotProps }}
          placeholder={selected.length === 0 ? placeholder : undefined}
          error={props["aria-invalid"] === true}
          sx={floating ? undefined : { "& .MuiInputBase-root": { minHeight: 36, py: "2px !important" } }}
        />
      )}
    />
  )
}
