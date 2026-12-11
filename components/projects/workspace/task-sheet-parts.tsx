"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { WithTooltip } from "@/components/shared/with-tooltip"

/** Notion-style auto-grow: height tracks content instead of scrolling internally. */
export function autosize(el: HTMLTextAreaElement) {
  el.style.height = "auto"
  el.style.height = `${el.scrollHeight}px`
}

export function Section({
  icon: Icon,
  title,
  count,
  help,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  count?: string | number
  /** Explains the section; shown on hovering/focusing its title. */
  help?: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 border-b pb-1.5 text-sm font-semibold">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <WithTooltip label={help}>
          <span tabIndex={help ? 0 : undefined} className={help ? "cursor-help" : undefined}>
            {title}
          </span>
        </WithTooltip>
        {count !== undefined && <span className="font-normal text-muted-foreground">{count}</span>}
      </h3>
      {children}
    </section>
  )
}

/** Inline "+ Adicionar…" row: borderless input, Enter submits. */
export function AddRow({ placeholder, disabled, onAdd }: { placeholder: string; disabled: boolean; onAdd: (value: string) => Promise<boolean> }) {
  const [value, setValue] = useState("")
  return (
    <form
      className="flex items-center gap-2 rounded-md px-2 text-muted-foreground hover:bg-muted/50"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!value.trim()) return
        if (await onAdd(value)) setValue("")
      }}
    >
      <Plus className="h-4 w-4 shrink-0" />
      <input
        value={value}
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="h-8 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
    </form>
  )
}
