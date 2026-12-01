"use client"

import { useMemo, useState, type ReactNode } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { ColorBadge } from "@/components/shared/color-badge"
import { Button } from "@/components/ui/button"

const VISIBLE = 6
const NO_CLIENT = "__none__"

/**
 * SOAP favorites/templates grouped by the client they were saved for. Each group can be minimized,
 * and shows 6 cards with "Mostrar mais" for the rest.
 */
export function SavedCallGroups<T extends { id: string; clientId: string | null }>({
  items,
  clients,
  renderCard,
}: {
  items: T[]
  clients: { id: string; name: string; color: string }[]
  renderCard: (item: T) => ReactNode
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())

  const groups = useMemo(() => {
    const byId = new Map(clients.map((c) => [c.id, c]))
    const map = new Map<string, T[]>()
    for (const item of items) {
      const key = item.clientId && byId.has(item.clientId) ? item.clientId : NO_CLIENT
      map.set(key, [...(map.get(key) ?? []), item])
    }
    return [...map.entries()]
      .map(([key, list]) => ({ key, client: byId.get(key) ?? null, items: list }))
      .sort((a, b) => (a.client ? 0 : 1) - (b.client ? 0 : 1) || (a.client?.name ?? "").localeCompare(b.client?.name ?? "", "pt-BR"))
  }, [items, clients])

  const toggle = (setter: typeof setCollapsed, key: string) =>
    setter((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  return (
    <div className="space-y-6">
      {groups.map((group) => {
        const isCollapsed = collapsed.has(group.key)
        const showAll = expanded.has(group.key)
        const visible = showAll ? group.items : group.items.slice(0, VISIBLE)
        const hidden = group.items.length - visible.length
        return (
          <section key={group.key} className="space-y-3">
            <div className="flex items-center gap-2 border-b pb-2">
              {group.client ? (
                <ColorBadge label={group.client.name} color={group.client.color} solid />
              ) : (
                <span className="text-sm font-medium text-muted-foreground">Sem cliente</span>
              )}
              <span className="text-sm text-muted-foreground">{group.items.length}</span>
              <div className="flex-1" />
              <Button variant="ghost" size="sm" onClick={() => toggle(setCollapsed, group.key)} aria-expanded={!isCollapsed}>
                {isCollapsed ? <ChevronDown className="mr-1 h-4 w-4" /> : <ChevronUp className="mr-1 h-4 w-4" />}
                {isCollapsed ? "Maximizar" : "Minimizar"}
              </Button>
            </div>
            {!isCollapsed && (
              <>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{visible.map((item) => renderCard(item))}</div>
                {(hidden > 0 || showAll) && group.items.length > VISIBLE && (
                  <div className="flex justify-center">
                    <Button variant="outline" size="sm" onClick={() => toggle(setExpanded, group.key)}>
                      {showAll ? "Mostrar menos" : `Mostrar mais (${hidden})`}
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>
        )
      })}
    </div>
  )
}

