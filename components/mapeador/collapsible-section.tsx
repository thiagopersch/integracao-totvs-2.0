"use client"

import { useState, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface CollapsibleSectionProps {
  title: string
  description?: string
  defaultOpen?: boolean
  children: ReactNode
}

export function CollapsibleSection({ title, description, defaultOpen = true, children }: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <Card>
      <CardHeader
        className="flex cursor-pointer select-none items-center justify-between gap-4 space-y-0"
        onClick={() => setOpen((v) => !v)}
      >
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {/* The keyboard and screen reader entry point: its click reaches the header's handler. */}
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? "Recolher" : "Expandir"} ${title}`}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-8"
        >
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </button>
      </CardHeader>
      <CardContent className={cn(!open && "hidden", "print:block")}>{children}</CardContent>
    </Card>
  )
}
