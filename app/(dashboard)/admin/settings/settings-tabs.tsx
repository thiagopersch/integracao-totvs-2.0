"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TableSkeleton } from "@/components/shared/table-skeleton"

export type SettingsTab = "integrations" | "legal" | "ia"

/** Only the active tab is rendered by the server, so switching navigates. */
export function SettingsTabs({ active, children }: { active: SettingsTab; children: React.ReactNode }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <Tabs value={active} onValueChange={(tab) => startTransition(() => router.push(`/admin/settings?tab=${tab}`))}>
      <TabsList>
        <TabsTrigger value="integrations">Integrações</TabsTrigger>
        <TabsTrigger value="legal">Textos legais</TabsTrigger>
        <TabsTrigger value="ia">IA</TabsTrigger>
      </TabsList>
      <TabsContent value={active} className="pt-4">
        {pending ? <TableSkeleton /> : children}
      </TabsContent>
    </Tabs>
  )
}
