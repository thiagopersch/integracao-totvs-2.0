"use client"

import { useDeferredValue, useMemo, useState } from "react"
import { Search } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import type { Client } from "@/generated/prisma/client"

function normalizeSearch(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
}

interface ClientAccessPickerProps {
  clients: Pick<Client, "id" | "name" | "color">[]
  value: string[]
  onChange: (clientIds: string[]) => void
}

/** Searchable checklist of the clients a user may access — used by the user form and the "Clientes" dialog. */
export function ClientAccessPicker({ clients, value, onChange }: ClientAccessPickerProps) {
  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)
  const selected = useMemo(() => new Set(value), [value])
  const filtered = useMemo(() => {
    const term = normalizeSearch(deferredSearch)
    if (!term) return clients
    return clients.filter((client) => normalizeSearch(client.name).includes(term))
  }, [clients, deferredSearch])

  function toggle(clientId: string) {
    const next = new Set(selected)
    if (next.has(clientId)) next.delete(clientId)
    else next.add(clientId)
    onChange(Array.from(next))
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          // Enter here must not submit the surrounding form.
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault() }}
          placeholder="Buscar cliente..."
          aria-label="Buscar cliente"
          className="pl-7"
        />
      </div>
      <div className="max-h-[30vh] overflow-y-auto">
        {filtered.length === 0 ? (
          <p className="p-4 text-center text-sm text-muted-foreground">Nenhum cliente encontrado.</p>
        ) : (
          <div className="columns-1 gap-2 sm:columns-3">
            {filtered.map((client) => {
              const checked = selected.has(client.id)
              return (
                <label
                  key={client.id}
                  className={cn(
                    "mb-1.5 flex cursor-pointer break-inside-avoid items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors",
                    checked ? "border-primary bg-primary/10 font-medium" : "border-transparent hover:bg-muted"
                  )}
                >
                  <Checkbox checked={checked} onCheckedChange={() => toggle(client.id)} />
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: client.color }} />
                  <span className="truncate" title={client.name}>{client.name}</span>
                </label>
              )
            })}
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {value.length} selecionado{value.length === 1 ? "" : "s"}
      </p>
    </div>
  )
}
