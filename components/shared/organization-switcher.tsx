"use client"

import { useState } from "react"
import { Building2 } from "lucide-react"
import { switchOrganization } from "@/actions/auth/organization"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/lib/toast"
import type { OrganizationOption } from "@/queries/organizations"

export function OrganizationSwitcher({ organizations, current }: { organizations: OrganizationOption[]; current: string }) {
  const [switching, setSwitching] = useState(false)
  const items = organizations.map((o) => ({ value: o.id, label: o.name }))

  async function choose(id: string | null) {
    if (!id || id === current) return
    setSwitching(true)
    const result = await switchOrganization(id).catch(() => ({ success: false as const, error: "Não foi possível trocar de organização" }))
    if (!result.success) {
      setSwitching(false)
      return toast.error(result.error)
    }
    // A full load: menu, data, filters, colors and identity all belong to the organization.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito: a sessão mudou
    window.location.assign("/")
  }

  return (
    <Select items={items} value={current} onValueChange={choose} disabled={switching}>
      <SelectTrigger aria-label="Organização" className="w-auto max-w-32 gap-2 sm:max-w-56">
        <Building2 className="size-4 shrink-0" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
