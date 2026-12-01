"use client"

import Collapse from "@mui/material/Collapse"

import { Button } from "@/components/ui/button"
import { InputVariantProvider } from "@/components/ui/field"
import { cn } from "@/lib/utils"

interface DataTableFilterPanelProps {
  children: React.ReactNode
  onApply: () => void
  onClear: () => void
  /** One field per row, scrolling past ~half the viewport — for narrow containers (e.g. a sidebar)
   *  where the default up-to-4-column grid would crush the inputs. */
  singleColumn?: boolean
}

/**
 * Slides the filter box open and closed. Closed, nothing stays mounted. `className` wraps the box —
 * put the spacing above it there (as padding), so it animates with the box instead of jumping.
 */
export function FilterPanelCollapse({ open, className, children }: { open: boolean; className?: string; children: React.ReactNode }) {
  return (
    <Collapse
      in={open}
      timeout={250}
      unmountOnExit
      // No outer margin from the parent's spacing; instant for users who ask for reduced motion.
      sx={{ mt: "0 !important", "@media (prefers-reduced-motion: reduce)": { transition: "none !important" } }}
    >
      <div className={className}>{children}</div>
    </Collapse>
  )
}

/**
 * Filter box shown between the table toolbar and the grid. Children order convention: select fields
 * (Select, OptionSelect, MultiSelect, Combobox) first, then text inputs, date ranges, sliders and
 * switches/checkboxes last.
 */
export function DataTableFilterPanel({ children, onApply, onClear, singleColumn = false }: DataTableFilterPanelProps) {
  return (
    <div className="rounded-xl bg-muted p-4 space-y-4">
      <div
        className={cn(
          "grid grid-cols-1 gap-4",
          singleColumn ? "max-h-[50vh] overflow-y-auto pr-1" : "md:grid-cols-2 lg:grid-cols-4"
        )}
      >
        {/* Filters are secondary controls: keep them outlined (forms elsewhere are filled). */}
        <InputVariantProvider value="outlined">{children}</InputVariantProvider>
      </div>
      {/* Below 768px: full width, stacked with "Filtrar" on top. */}
      <div className="flex flex-col-reverse items-stretch gap-2 md:flex-row md:items-center md:justify-end">
        <Button type="button" variant="ghost" className="w-full text-destructive hover:text-destructive md:w-auto" onClick={onClear}>
          Limpar
        </Button>
        <Button type="button" variant="default" className="w-full md:w-auto" onClick={onApply}>
          Filtrar
        </Button>
      </div>
    </div>
  )
}
