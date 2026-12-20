"use client"

import { useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { SlidingPanels } from "@/components/ui/sliding-panels"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

type Sub = "config" | "instrucoes"

const isSub = (v: string | null): v is Sub => v === "config" || v === "instrucoes"

/** Assistente IA sub-tabs. Both panels are rendered by the server up front, so switching never fetches.
 *  A panel is `null` when the user lacks its permission: its tab is not offered. */
export function AiTabs({ config, instructions }: { config: React.ReactNode | null; instructions: React.ReactNode | null }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const urlSub = searchParams.get("sub")
  const available: Sub[] = [...(config ? (["config"] as const) : []), ...(instructions ? (["instrucoes"] as const) : [])]
  const resolve = (value: string | null): Sub => (isSub(value) && available.includes(value) ? value : available[0] ?? "config")
  const [sub, setSub] = useState<Sub>(resolve(urlSub))

  // Back/forward changes the URL: follow it (adjusting state while rendering, not in an effect).
  const [seenUrl, setSeenUrl] = useState(urlSub)
  if (seenUrl !== urlSub) {
    setSeenUrl(urlSub)
    setSub(resolve(urlSub))
  }

  function select(next: Sub) {
    if (next === sub) return
    setSub(next)
    window.history.pushState(null, "", `${pathname}?tab=ia&sub=${next}`)
  }

  return (
    <Tabs value={sub} onValueChange={select}>
      <TabsList>
        {config && <TabsTrigger value="config">Assistentes</TabsTrigger>}
        {instructions && <TabsTrigger value="instrucoes">Instruções</TabsTrigger>}
      </TabsList>
      <SlidingPanels
        value={sub}
        panels={[
          ...(config ? [{ value: "config", content: <div className="pt-4">{config}</div> }] : []),
          ...(instructions ? [{ value: "instrucoes", content: <div className="pt-4">{instructions}</div> }] : []),
        ]}
      />
    </Tabs>
  )
}
