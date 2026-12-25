"use client"

import { useState } from "react"
import IconButton from "@mui/material/IconButton"
import Tooltip from "@mui/material/Tooltip"
import { CircleHelp } from "lucide-react"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FIRST_STEPS, PAGE_HELP } from "@/lib/page-help"

export function PageHelpButton({ href, label }: { href: string; label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Tooltip title="Ajuda desta página">
        <IconButton aria-label="Ajuda desta página" onClick={() => setOpen(true)}>
          <CircleHelp className="size-5" />
        </IconButton>
      </Tooltip>
      <PageHelpDialog href={href} label={label} open={open} onOpenChange={setOpen} />
    </>
  )
}

export function PageHelpDialog({
  href,
  label,
  open,
  onOpenChange,
}: {
  href: string
  label: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4 text-sm">
          <p>{PAGE_HELP[href] ?? "Ainda não há ajuda para esta página."}</p>
          <div className="space-y-2">
            <p className="font-medium">Primeiros passos</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              {FIRST_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
