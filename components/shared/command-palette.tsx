"use client"

import { useEffect, useMemo, useState } from "react"
import { Search } from "lucide-react"
import Dialog from "@mui/material/Dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useDebounce } from "@/hooks/use-debounce"
import type { NavGroup } from "@/lib/nav-items"
import type { SearchHit } from "@/services/global-search.service"
import { cn } from "@/lib/utils"

const normalized = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()

/** Ctrl/Cmd+K: jump to any page or record. Pages filter at once; records come from /api/search. */
export function CommandPalette({
  open,
  onOpenChange,
  groups,
  onNavigate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: NavGroup[]
  onNavigate: (href: string) => void
}) {
  const [term, setTerm] = useState("")
  const [index, setIndex] = useState(0)
  const [found, setFound] = useState<{ term: string; hits: SearchHit[] }>({ term: "", hits: [] })
  const query = useDebounce(term.trim(), 250)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        onOpenChange(true)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [onOpenChange])

  useEffect(() => {
    if (query.length < 2) return
    const controller = new AbortController()
    fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : { hits: [] }))
      .then((data: { hits: SearchHit[] }) => setFound({ term: query, hits: data.hits }))
      .catch(() => {
        if (!controller.signal.aborted) setFound({ term: query, hits: [] })
      })
    return () => controller.abort()
  }, [query])

  const pages = useMemo<SearchHit[]>(() => {
    const words = normalized(term).split(/\s+/).filter(Boolean)
    return groups
      .flatMap((group) => group.items.map((item) => ({ group: "Páginas", id: item.href, label: item.label, detail: group.label, href: item.href })))
      .filter((page) => words.every((word) => normalized(`${page.detail} ${page.label}`).includes(word)))
      .slice(0, words.length ? 6 : 8)
  }, [groups, term])

  const searching = term.trim().length >= 2 && found.term !== term.trim()
  const results = [...pages, ...(term.trim().length >= 2 && !searching ? found.hits : [])]
  const selected = Math.min(index, Math.max(results.length - 1, 0))

  function close() {
    onOpenChange(false)
    setTerm("")
    setIndex(0)
  }

  function go(hit: SearchHit) {
    close()
    onNavigate(hit.href)
  }

  function onInputKey(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      const step = event.key === "ArrowDown" ? 1 : -1
      setIndex((selected + step + results.length) % Math.max(results.length, 1))
    } else if (event.key === "Enter" && results[selected]) {
      event.preventDefault()
      go(results[selected])
    }
  }

  return (
    // MUI's dialog directly: nothing typed here is lost by closing, so no "discard changes?".
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm" aria-label="Busca global" sx={{ "& .MuiDialog-container": { alignItems: "flex-start" } }}>
      <div className="flex items-center gap-2 border-b border-border p-3">
        <Search className="size-4 text-muted-foreground" />
        <Input
          autoFocus
          aria-label="Buscar páginas, clientes, demandas, projetos, sentenças e fontes"
          placeholder="Buscar páginas, clientes, demandas, projetos…"
          value={term}
          onChange={(event) => {
            setTerm(event.target.value)
            setIndex(0)
          }}
          onKeyDown={onInputKey}
        />
      </div>
      <ul className="max-h-[60vh] overflow-y-auto p-2" role="listbox">
        {results.map((hit, position) => (
          <li key={`${hit.group}-${hit.id}`}>
            {hit.group !== results[position - 1]?.group && (
              <p className="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{hit.group}</p>
            )}
            <button
              type="button"
              role="option"
              aria-selected={position === selected}
              ref={position === selected ? (node) => node?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseMove={() => setIndex(position)}
              onClick={() => go(hit)}
              className={cn("flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm", position === selected && "bg-primary/10")}
            >
              <span className="min-w-0 flex-1 truncate">{hit.label}</span>
              {hit.detail && <span className="shrink-0 text-xs text-muted-foreground">{hit.detail}</span>}
            </button>
          </li>
        ))}
        {searching && <Skeleton className="mx-2 my-2 h-6" />}
        {!searching && results.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">Nada encontrado</li>}
      </ul>
    </Dialog>
  )
}
