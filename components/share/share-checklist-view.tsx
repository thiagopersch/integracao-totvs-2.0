"use client"

import { useMemo, useState } from "react"
import { TbcChecklistClient } from "@/components/tbc-checklist/tbc-checklist-client"
import { createShareChecklistSource } from "@/components/share/share-checklist-source"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Dataserver } from "@/generated/prisma/client"
import type { TbcChecklistView } from "@/services/tbc-checklist.service"

export type ShareChecklistTbc = {
  id: string
  name: string
  clientName: string
  checklists: TbcChecklistView[]
}

/** The checklist screen of a share link: the same component as the internal one, read-only, reading TOTVS through the link's route. */
export function ShareChecklistView({ publicId, tbcs, dataservers }: { publicId: string; tbcs: ShareChecklistTbc[]; dataservers: Dataserver[] }) {
  const source = useMemo(() => createShareChecklistSource(publicId), [publicId])
  const [tbcId, setTbcId] = useState(tbcs[0]?.id ?? "")
  const tbc = tbcs.find((t) => t.id === tbcId) ?? tbcs[0]
  if (!tbc) return null

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100vh-9rem)]">
      {tbcs.length > 1 && (
        <div className="flex max-w-md flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Base TOTVS</span>
          <Select items={tbcs.map((t) => ({ value: t.id, label: t.name }))} value={tbc.id} onValueChange={(id) => id && setTbcId(id)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {tbcs.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <TbcChecklistClient
          key={tbc.id}
          readOnly
          source={source}
          tbc={{ id: tbc.id, name: tbc.name, client: { name: tbc.clientName } }}
          dataservers={dataservers}
          checklists={tbc.checklists}
        />
      </div>
    </div>
  )
}
