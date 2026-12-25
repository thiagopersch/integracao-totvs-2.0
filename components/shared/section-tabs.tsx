"use client"

import { useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { WithTooltip } from "@/components/shared/with-tooltip"

export type Section = {
  value: string
  label: React.ReactNode
  /** Short explanation shown when hovering the tab. */
  hint?: string
  content?: React.ReactNode
  /** Second level of tabs; used instead of `content`. */
  items?: Section[]
}

/**
 * Tabs built from a list, with a second level where an entry has more than one box. Panels stay
 * mounted so what was typed in one of them survives switching tabs.
 */
export function SectionTabs({
  sections,
  value,
  onValueChange,
  keepMounted = true,
}: {
  sections: Section[]
  value?: string
  onValueChange?: (value: string) => void
  /** Off for long lists: only the open panel is rendered. */
  keepMounted?: boolean
}) {
  const [inner, setInner] = useState(sections[0]?.value ?? "")
  const wanted = value ?? inner
  // A tab can disappear (permission, data): fall back to the first one.
  const current = sections.some((s) => s.value === wanted) ? wanted : (sections[0]?.value ?? "")

  return (
    <Tabs
      value={current}
      onValueChange={(next: string) => {
        setInner(next)
        onValueChange?.(next)
      }}
      className="min-w-0 gap-4"
    >
      <TabsList className="border-b">
        {sections.map((section) => (
          <TabsTrigger key={section.value} value={section.value}>
            {section.hint ? (
              <WithTooltip label={section.hint}>
                <span>{section.label}</span>
              </WithTooltip>
            ) : (
              section.label
            )}
          </TabsTrigger>
        ))}
      </TabsList>
      {sections.map((section) => (
        <TabsContent key={section.value} value={section.value} keepMounted={keepMounted} className="min-w-0">
          {section.items && section.items.length > 1 ? (
            <SectionTabs sections={section.items} keepMounted={keepMounted} />
          ) : (
            (section.items?.[0]?.content ?? section.content)
          )}
        </TabsContent>
      ))}
    </Tabs>
  )
}
