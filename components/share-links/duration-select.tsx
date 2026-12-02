"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SHARE_DURATIONS, type ShareDurationKey } from "@/lib/share/durations"

const ITEMS = SHARE_DURATIONS.map((d) => ({ value: d.key, label: d.label }))

export function DurationSelect({
  value,
  onValueChange,
  id,
}: {
  value: ShareDurationKey
  onValueChange: (value: ShareDurationKey) => void
  id?: string
}) {
  return (
    <Select items={ITEMS} value={value} onValueChange={(v) => v && onValueChange(v as ShareDurationKey)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
