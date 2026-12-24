"use client"

import { Field, FieldLabel } from "@/components/ui/field"
import { HOME_DEFAULT } from "@/lib/preferences"
import { visibleNavGroups } from "@/lib/nav-items"
import { usePreference } from "@/providers/preferences-provider"

/** Where the user lands after signing in. */
export function HomePageSelect({ permissions }: { permissions: string[] }) {
  const [home, setHome] = usePreference<string>("home")
  return (
    <Field>
      <FieldLabel htmlFor="home-page">Página inicial</FieldLabel>
      <select
        id="home-page"
        value={home ?? HOME_DEFAULT}
        onChange={(event) => setHome(event.target.value)}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        {visibleNavGroups(permissions).map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.items.map((item) => (
              <option key={item.href} value={item.href}>
                {item.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </Field>
  )
}
