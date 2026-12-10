"use client"

import { useMemo, useState } from "react"
import { Check, ChevronRight, Minus, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Collapsible } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RM_SYSTEM_NAMES } from "@/config/tbc-permission-models"
import type { PermissionSystem } from "@/lib/tbc-permission/permission-tree"

const STATUS_ITEMS = [
  { value: "all", label: "Todas" },
  { value: "enabled", label: "Habilitadas" },
  { value: "disabled", label: "Não habilitadas" },
]

/** System → profile → group → functionality, as returned by the permissions query. */
export function PermissionResultTree({ systems }: { systems: PermissionSystem[] }) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("all")

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term && status === "all") return systems
    return systems.map((system) => ({
      ...system,
      profiles: system.profiles.map((profile) => ({
        ...profile,
        groups: profile.groups
          .map((group) => ({
            ...group,
            items: group.items.filter(
              (item) =>
                (status === "all" || item.enabled === (status === "enabled")) &&
                (!term || `${group.name} ${item.name} ${item.tagmenu}`.toLowerCase().includes(term))
            ),
          }))
          .filter((group) => group.items.length > 0),
      })),
    }))
  }, [systems, search, status])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select items={STATUS_ITEMS} value={status} onValueChange={(v) => setStatus(v || "all")}>
          <SelectTrigger className="w-full sm:w-56" aria-label="Situação">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por grupo, funcionalidade ou menu..."
            aria-label="Buscar permissão"
            className="pl-9"
          />
        </div>
      </div>

      <ul className="flex flex-col gap-1">
        {filtered.map((system) => (
          <li key={system.codSistema}>
            <Node
              defaultOpen
              label={RM_SYSTEM_NAMES[system.codSistema] ?? system.codSistema}
              badge={system.supervisor ? "Supervisor" : `${system.profiles.length} perfil(is)`}
            >
              {system.profiles.map((profile) => (
                <Node
                  key={`${profile.codColigada}-${profile.codPerfil}`}
                  label={`Coligada ${profile.codColigada}: ${profile.codPerfil ?? "sem perfil"}${profile.nomePerfil ? ` — ${profile.nomePerfil}` : ""}`}
                  badge={`${profile.enabled} de ${profile.total} habilitadas`}
                >
                  {profile.groups.length === 0 && (
                    <p className="py-1 pl-6 text-xs text-muted-foreground">Nenhuma funcionalidade para mostrar.</p>
                  )}
                  {profile.groups.map((group) => (
                    <Node key={group.name} label={group.name} badge={`${group.items.length}`}>
                      <ul>
                        {group.items.map((item) => (
                          <li key={item.key} className="flex items-center gap-2 py-1 pl-6 text-sm">
                            {item.enabled ? (
                              <Check className="h-4 w-4 shrink-0 text-success" aria-hidden />
                            ) : (
                              <Minus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                            )}
                            <span className={item.enabled ? "" : "text-muted-foreground"}>{item.name}</span>
                            <span className="sr-only">{item.enabled ? "habilitada" : "não habilitada"}</span>
                            <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                              {item.tagmenu}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </Node>
                  ))}
                </Node>
              ))}
            </Node>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Node({
  label,
  badge,
  defaultOpen,
  children,
}: {
  label: string
  badge: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(!!defaultOpen)
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <Collapsible.Trigger
        render={
          <button type="button" className="flex w-full cursor-pointer items-center gap-2 py-1 text-left text-sm">
            <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
            <span className="font-medium">{label}</span>
            <Badge variant="outline" className="ml-auto shrink-0">
              {badge}
            </Badge>
          </button>
        }
      />
      <Collapsible.Panel className="border-l pl-4">{children}</Collapsible.Panel>
    </Collapsible.Root>
  )
}
