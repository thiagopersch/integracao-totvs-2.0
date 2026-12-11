"use client"

import { useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { SlidingPanels } from "@/components/ui/sliding-panels"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

type Sub = "config" | "instrucoes"

const isSub = (v: string | null): v is Sub => v === "config" || v === "instrucoes"

/** Assistente IA sub-tabs. Both panels are rendered by the server up front, so switching never fetches. */
export function AiTabs({ config, instructions }: { config: React.ReactNode; instructions: React.ReactNode }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const urlSub = searchParams.get("sub")
  const [sub, setSub] = useState<Sub>(isSub(urlSub) ? urlSub : "config")

  // Back/forward changes the URL: follow it (adjusting state while rendering, not in an effect).
  const [seenUrl, setSeenUrl] = useState(urlSub)
  if (seenUrl !== urlSub) {
    setSeenUrl(urlSub)
    setSub(isSub(urlSub) ? urlSub : "config")
  }

  function select(next: Sub) {
    if (next === sub) return
    setSub(next)
    window.history.pushState(null, "", `${pathname}?tab=ia&sub=${next}`)
  }

  return (
    <Tabs value={sub} onValueChange={select}>
      <TabsList>
        <TabsTrigger value="config">Configuração</TabsTrigger>
        <TabsTrigger value="instrucoes">Instruções</TabsTrigger>
      </TabsList>
      <SlidingPanels
        value={sub}
        panels={[
          { value: "config", content: <div className="pt-4">{config}</div> },
          { value: "instrucoes", content: <div className="pt-4">{instructions}</div> },
        ]}
      />
    </Tabs>
  )
}
