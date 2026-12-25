"use client"

import { useEffect, useState } from "react"
import { LayoutTemplate, Play, Square, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { intervalDraft } from "@/lib/demand-draft"
import type { DemandTemplate } from "@/lib/preferences"
import { usePreference } from "@/providers/preferences-provider"
import type { DemandFormDefaults } from "@/components/demands/demand-form-dialog"

const STOPWATCH_KEY = "demand-stopwatch"

const elapsed = (since: number, now: number) => {
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":")
}

/** Stopwatch (kept in this browser, survives reloads) and the user's saved demand templates. */
export function DemandLaunchTools({ onStart }: { onStart: (defaults: DemandFormDefaults) => void }) {
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [templates, setTemplates] = usePreference<{ items: DemandTemplate[] }>("demandTemplates")

  useEffect(() => {
    const read = () => {
      setStartedAt(Number(localStorage.getItem(STOPWATCH_KEY)) || null)
      setNow(Date.now())
    }
    const first = setTimeout(read, 0)
    const tick = setInterval(read, 1_000)
    return () => {
      clearTimeout(first)
      clearInterval(tick)
    }
  }, [])

  function toggle() {
    if (startedAt) {
      localStorage.removeItem(STOPWATCH_KEY)
      setStartedAt(null)
      onStart(intervalDraft(new Date(startedAt), new Date()))
      return
    }
    const at = Date.now()
    localStorage.setItem(STOPWATCH_KEY, String(at))
    setStartedAt(at)
    setNow(at)
  }

  return (
    <>
      <Button variant="outline" onClick={toggle} className="tabular-nums">
        {startedAt ? <Square className="mr-2 h-4 w-4 text-destructive" /> : <Play className="mr-2 h-4 w-4" />}
        {startedAt ? `Parar (${elapsed(startedAt, now)})` : "Cronômetro"}
      </Button>
      {!!templates?.items.length && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <LayoutTemplate className="mr-2 h-4 w-4" /> Modelos
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {templates.items.map((template) => (
              <DropdownMenuItem key={template.name} onClick={() => onStart(template.values)}>
                <span className="flex-1">{template.name}</span>
                <button
                  type="button"
                  aria-label={`Excluir modelo ${template.name}`}
                  className="ml-4 text-muted-foreground hover:text-destructive"
                  onClick={(event) => {
                    event.stopPropagation()
                    setTemplates({ items: templates.items.filter((t) => t.name !== template.name) })
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  )
}
