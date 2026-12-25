"use client"

import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { HOME_DEFAULT } from "@/lib/preferences"
import { visibleNavGroups } from "@/lib/nav-items"
import { usePreference } from "@/providers/preferences-provider"

/** Where the user lands after signing in. */
export function HomePageSelect({ permissions }: { permissions: string[] }) {
  const [home, setHome] = usePreference<string>("home")
  const items = visibleNavGroups(permissions).flatMap((group) =>
    group.items.map((item) => ({ value: item.href, label: item.label, group: group.label }))
  )
  return (
    <Field>
      <FieldLabel htmlFor="home-page">Página inicial</FieldLabel>
      <Combobox
        id="home-page"
        items={items}
        value={home ?? HOME_DEFAULT}
        onValueChange={(value) => setHome(value || HOME_DEFAULT)}
        placeholder="Buscar página..."
      />
    </Field>
  )
}
