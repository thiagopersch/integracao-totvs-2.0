"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { saveMyCalendars } from "@/actions/agenda-calendars"
import { ActionBar } from "@/components/shared/action-bar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { toast } from "@/lib/toast"

export type MyCalendarOption = { id: string; name: string; primary: boolean; color: string }

/** Profile card: which calendars of the connected Google account are the user's, and so appear in the Agenda. */
export function MyCalendarsCard({ options, selected }: { options: MyCalendarOption[]; selected: string[] }) {
  const router = useRouter()
  // Nothing registered yet: the Agenda shows only the primary calendar, so that is what starts ticked.
  const initial = selected.length ? selected : options.filter((o) => o.primary).map((o) => o.id)
  const [chosen, setChosen] = useState(() => new Set(initial))
  const [busy, setBusy] = useState(false)

  function toggle(id: string) {
    setChosen((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  async function save() {
    setBusy(true)
    const result = await saveMyCalendars({ calendarIds: [...chosen] })
    setBusy(false)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success("Suas agendas foram salvas")
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Minhas agendas</CardTitle>
        <CardDescription>
          Escolha quais agendas da sua conta Google são suas. A Agenda mostra e grava eventos somente nelas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="max-h-64 space-y-1.5 overflow-y-auto">
          {options.map((option) => (
            <label
              key={option.id}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
            >
              <Checkbox checked={chosen.has(option.id)} onCheckedChange={() => toggle(option.id)} />
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
              <span className="truncate" title={option.name}>
                {option.name}
              </span>
              {option.primary && <span className="text-xs text-muted-foreground">principal</span>}
            </label>
          ))}
        </div>
        <ActionBar>
          <Button onClick={() => void save()} disabled={busy || chosen.size === 0}>
            {busy ? "Salvando..." : "Salvar agendas"}
          </Button>
        </ActionBar>
      </CardContent>
    </Card>
  )
}
