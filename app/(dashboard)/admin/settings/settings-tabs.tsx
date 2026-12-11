"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import type { SettingsTab } from "@/lib/settings-tabs"

/** Only the active tab is rendered by the server, so switching navigates. */
export function SettingsTabs({
  active,
  tabs,
  children,
}: {
  active: SettingsTab
  tabs: { value: SettingsTab; label: string }[]
  children: React.ReactNode
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <Tabs value={active} onValueChange={(tab) => startTransition(() => router.push(`/admin/settings?tab=${tab}`))}>
      <TabsList>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={active} className="pt-4">
        {pending ? <TableSkeleton /> : children}
      </TabsContent>
    </Tabs>
  )
}
