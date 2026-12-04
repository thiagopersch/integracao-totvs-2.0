"use client"

import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Filter as FilterIcon } from "lucide-react"
import { useDebounce } from "@/hooks/use-debounce"
import { memo, useState, useEffect, useRef } from "react"

interface DataTableToolbarProps {
  searchable?: boolean
  searchPlaceholder?: string
  searchDefaultValue?: string
  onSearch?: (value: string) => void
  toolbarActions?: React.ReactNode
  pageSizeSelect?: React.ReactNode
  hasFilterPanel?: boolean
  filtersOpen?: boolean
  onToggleFilters?: () => void
}

export const DataTableToolbar = memo(function DataTableToolbar({
  searchable = true,
  searchPlaceholder = "Buscar...",
  searchDefaultValue = "",
  onSearch,
  toolbarActions,
  pageSizeSelect,
  hasFilterPanel = false,
  filtersOpen = false,
  onToggleFilters,
}: DataTableToolbarProps) {
  const [searchValue, setSearchValue] = useState(searchDefaultValue)
  const debouncedSearch = useDebounce(searchValue, 300)

  const onSearchRef = useRef(onSearch)
  useEffect(() => {
    onSearchRef.current = onSearch
  })

  // Compared by value (not a "first run" flag) so StrictMode's double effect run — or a re-mount —
  // doesn't fire a spurious search, which would trigger an extra navigation/server render.
  const lastSearch = useRef(searchDefaultValue)
  useEffect(() => {
    if (debouncedSearch === lastSearch.current) return
    lastSearch.current = debouncedSearch
    onSearchRef.current?.(debouncedSearch)
  }, [debouncedSearch])

  return (
    // Below 768px the search takes the first line and the buttons share the next ones, so the bar
    // doesn't push the records off the first screen.
    <div className="flex flex-row flex-wrap items-center gap-2">
      {searchable && (
        <Input
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          className="h-9 w-full md:w-[180px] lg:w-[280px]"
        />
      )}
      {hasFilterPanel && (
        <Button
          type="button"
          size="sm"
          className="h-9 max-md:flex-auto"
          aria-pressed={filtersOpen}
          onClick={onToggleFilters}
        >
          <FilterIcon className="h-4 w-4 mr-2" /> Filtro
        </Button>
      )}
      <div className="hidden flex-1 md:block" />
      {pageSizeSelect && <div className="flex max-md:flex-auto max-md:*:flex-auto md:contents">{pageSizeSelect}</div>}
      {/* Pages pass buttons, links or a wrapper with several of them. */}
      <div className="flex flex-wrap items-center gap-2 empty:hidden max-md:flex-auto max-md:*:flex-auto max-md:[&>div]:flex max-md:[&>div]:flex-wrap max-md:[&>div]:gap-2">
        {toolbarActions}
      </div>
    </div>
  )
})
