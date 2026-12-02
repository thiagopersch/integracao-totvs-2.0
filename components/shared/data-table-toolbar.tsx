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
    // Below 768px every control takes the full width, one below the other.
    <div className="flex flex-col items-stretch gap-2 md:flex-row md:flex-wrap md:items-center">
      {searchable && (
        <Input
          placeholder={searchPlaceholder}
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          className="h-9 w-full md:w-[180px] lg:w-[280px]"
        />
      )}
      {hasFilterPanel && (
        <Button
          type="button"
          size="sm"
          className="h-9 w-full md:w-auto"
          aria-pressed={filtersOpen}
          onClick={onToggleFilters}
        >
          <FilterIcon className="h-4 w-4 mr-2" /> Filtro
        </Button>
      )}
      <div className="hidden flex-1 md:block" />
      {pageSizeSelect}
      {/* Pages pass buttons, links or a wrapper with several of them: all full width on phones. */}
      <div className="grid w-full grid-cols-2 gap-2 empty:hidden max-md:*:w-full max-md:*:min-w-0 max-md:[&>:last-child:nth-child(odd)]:col-span-2 max-md:[&>div]:grid max-md:[&>div]:grid-cols-2 max-md:[&>div]:gap-2 max-md:[&>div>:last-child:nth-child(odd)]:col-span-2 max-md:[&_a]:w-full max-md:[&_button]:w-full md:flex md:w-auto md:flex-row md:flex-wrap md:items-center">
        {toolbarActions}
      </div>
    </div>
  )
})
