"use client"

import { useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { SlidingPanels } from "@/components/ui/sliding-panels"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { SettingsTab } from "@/lib/settings-tabs"

/**
 * The server renders every visible tab once (each in its own Suspense), so switching is purely
 * client-side: no request, the data already loaded stays. Leaving the page and coming back (or
 * reloading) renders it all again. The URL follows through history.pushState, which Next syncs
 * with useSearchParams without asking the server for anything.
 */
export function SettingsTabs({
  active: initial,
  tabs,
}: {
  active: SettingsTab
  tabs: { value: SettingsTab; label: string; hint?: string; content: React.ReactNode }[]
}) {
  const pathname = usePathname()
  const urlTab = useSearchParams().get("tab")
  const [active, setActive] = useState<SettingsTab>(initial)

  // Back/forward (or any URL change) moves the tab (adjusting state while rendering, not in an effect).
  const [seenUrl, setSeenUrl] = useState(urlTab)
  if (seenUrl !== urlTab) {
    setSeenUrl(urlTab)
    const next = tabs.find((t) => t.value === urlTab)
    if (next) setActive(next.value)
  }

  function select(tab: SettingsTab) {
    if (tab === active) return
    setActive(tab)
    window.history.pushState(null, "", `${pathname}?tab=${tab}`)
  }

  return (
    <Tabs value={active} onValueChange={select}>
      <TabsList>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            <WithTooltip label={tab.hint}>
              <span>{tab.label}</span>
            </WithTooltip>
          </TabsTrigger>
        ))}
      </TabsList>
      <SlidingPanels
        value={active}
        panels={tabs.map(({ value, content }) => ({ value, content: <div className="pt-4">{content}</div> }))}
      />
    </Tabs>
  )
}
