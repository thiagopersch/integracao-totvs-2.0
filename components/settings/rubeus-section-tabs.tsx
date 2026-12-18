"use client"

import { useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

export type RubeusSectionKey = "connection" | "routine" | "accounts"

/** Sub-tabs of Gerais › Rubeus. Same approach as SettingsTabs: the server renders every visible
 *  section once, switching is client-side and only the URL (`section`) follows. */
export function RubeusSectionTabs({
  active: initial,
  sections,
}: {
  active: RubeusSectionKey
  sections: { value: RubeusSectionKey; label: string; content: React.ReactNode }[]
}) {
  const pathname = usePathname()
  const urlSection = useSearchParams().get("section")
  const [active, setActive] = useState<RubeusSectionKey>(initial)

  const [seenUrl, setSeenUrl] = useState(urlSection)
  if (seenUrl !== urlSection) {
    setSeenUrl(urlSection)
    const next = sections.find((s) => s.value === urlSection)
    if (next) setActive(next.value)
  }

  function select(section: RubeusSectionKey) {
    if (section === active) return
    setActive(section)
    window.history.pushState(null, "", `${pathname}?tab=rubeus&section=${section}`)
  }

  if (sections.length === 1) return <>{sections[0].content}</>
  const current = sections.find((s) => s.value === active) ?? sections[0]
  return (
    <div className="space-y-4">
      <Tabs value={current.value} onValueChange={select}>
        <TabsList>
          {sections.map((s) => (
            <TabsTrigger key={s.value} value={s.value}>
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {sections.map((s) => (
        <div key={s.value} hidden={s.value !== current.value}>
          {s.content}
        </div>
      ))}
    </div>
  )
}
