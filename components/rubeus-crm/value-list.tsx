import type { ReactNode } from "react"
import type { CrmValue } from "@/lib/rubeus-crm/types"

/** E-mails, phones…: one per line; the main one is followed by a grey italic "(principal)". */
export function ValueList({ items, empty = "—" }: { items: CrmValue[]; empty?: string }) {
  if (items.length === 0) return <span>{empty}</span>
  return (
    <ul className="space-y-0.5">
      {items.map((item) => (
        <li key={item.value} className="break-all">
          {item.value}
          {item.principal && <span className="ml-1 italic text-muted-foreground">(principal)</span>}
        </li>
      ))}
    </ul>
  )
}

/** Plain list of texts, one per line. */
export function TextList({ items, empty = "—" }: { items: string[]; empty?: string }) {
  if (items.length === 0) return <span>{empty}</span>
  return (
    <ul className="space-y-0.5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

export const yesNo = (v: boolean | null | undefined) => (v === null || v === undefined ? "—" : v ? "Sim" : "Não")
