"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { renewShareLink } from "@/actions/admin/share-links"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { toast } from "@/lib/toast"
import type { ShareDurationKey } from "@/lib/share/durations"
import { DurationSelect } from "./duration-select"
import type { ShareLinkRow } from "./shared"

export function ShareLinkRenewDialog({
  link,
  open,
  onOpenChange,
  onSaved,
}: {
  link: ShareLinkRow
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const [duration, setDuration] = useState<ShareDurationKey>("1w")
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    const result = await renewShareLink(link.id, { duration })
    setSaving(false)
    if (!result.success) return void toast.error(result.error || "Erro ao alterar a validade")
    toast.success("Validade atualizada")
    onOpenChange(false)
    onSaved()
  }

  return (
    <Dialog open={open} dirty={false} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Alterar validade</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <Field>
            <FieldLabel htmlFor="sl-renew">Nova validade</FieldLabel>
            <DurationSelect id="sl-renew" value={duration} onValueChange={setDuration} />
            <FieldDescription>
              Contada a partir de agora e substitui a validade atual. Um link expirado volta a funcionar; um link
              revogado não.
            </FieldDescription>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
