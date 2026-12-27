"use client"

import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { addRecentTest, NEVER_RESTORED, type RecentTest } from "@/lib/recent-tests"
import { usePreference } from "@/providers/preferences-provider"

/** Last tests of this screen, per user. Passwords, cards and personal data are never kept. */
export function useRecentTests<T extends object>(screen: "tpi" | "tpc" | "cielo", fields: (keyof T & string)[]) {
  const [saved, save] = usePreference<{ items: RecentTest[] }>(`recent:${screen}`)
  // Entries saved before a field stopped being restored still carry it.
  const items = (saved?.items ?? []).map((item) => ({
    ...item,
    values: Object.fromEntries(Object.entries(item.values).filter(([field]) => !NEVER_RESTORED.includes(field))),
  }))
  return {
    items,
    remember: (form: T) => save({ items: addRecentTest(items, form, fields) }),
    clear: () => save({ items: [] }),
  }
}

export function RecentTests({ items, onApply, onClear }: { items: RecentTest[]; onApply: (values: RecentTest["values"]) => void; onClear: () => void }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">Testes recentes:</span>
      {items.map((item) => (
        <Button key={item.at} type="button" size="sm" variant="outline" onClick={() => onApply(item.values)}>
          <RotateCcw className="size-3" />
          {[String(item.values.portalLink ?? item.values.environment ?? "").replace(/^https?:\/\//, "").slice(0, 30), new Date(item.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })]
            .filter(Boolean)
            .join(" · ")}
        </Button>
      ))}
      <Button type="button" size="sm" variant="ghost" onClick={onClear}>
        Limpar
      </Button>
    </div>
  )
}
