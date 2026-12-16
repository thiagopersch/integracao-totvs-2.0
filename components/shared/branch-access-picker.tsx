"use client"

import { useMemo } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

type PickerClient = { id: string; name: string; color: string }
type PickerBranch = { id: string; name: string; clientId: string }

interface BranchAccessPickerProps {
  /** Clients currently released to the user — only their branches are offered. */
  clients: PickerClient[]
  branches: PickerBranch[]
  value: string[]
  onChange: (branchIds: string[]) => void
}

/**
 * Optional restriction of a user to some branches of each released client. A client with no branch
 * ticked means "every branch of that client", so nothing here is required.
 */
export function BranchAccessPicker({ clients, branches, value, onChange }: BranchAccessPickerProps) {
  const selected = useMemo(() => new Set(value), [value])
  const groups = useMemo(
    () =>
      clients
        .map((client) => ({ client, branches: branches.filter((branch) => branch.clientId === client.id) }))
        .filter((group) => group.branches.length > 0),
    [clients, branches]
  )

  function toggle(branchId: string) {
    const next = new Set(selected)
    if (next.has(branchId)) next.delete(branchId)
    else next.add(branchId)
    onChange(Array.from(next))
  }

  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">Os clientes liberados não têm filiais cadastradas.</p>
  }

  return (
    <div className="max-h-[30vh] space-y-3 overflow-y-auto rounded-lg border p-2">
      {groups.map(({ client, branches: clientBranches }) => {
        const restricted = clientBranches.some((branch) => selected.has(branch.id))
        return (
          <div key={client.id} className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: client.color }} />
              <span className="truncate" title={client.name}>
                {client.name}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {restricted ? "somente as filiais marcadas" : "todas as filiais"}
              </span>
            </div>
            <div className="columns-1 gap-2 sm:columns-3">
              {clientBranches.map((branch) => {
                const checked = selected.has(branch.id)
                return (
                  <label
                    key={branch.id}
                    className={cn(
                      "mb-1.5 flex cursor-pointer break-inside-avoid items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors",
                      checked ? "border-primary bg-primary/10 font-medium" : "border-transparent hover:bg-muted"
                    )}
                  >
                    <Checkbox checked={checked} onCheckedChange={() => toggle(branch.id)} />
                    <span className="truncate" title={branch.name}>
                      {branch.name}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
