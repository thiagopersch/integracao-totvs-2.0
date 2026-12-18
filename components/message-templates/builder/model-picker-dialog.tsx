"use client"

import { Copy } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MESSAGE_CHANNEL_LABELS, MESSAGE_SCOPE_LABELS } from "@/lib/message-templates/events"
import { messageModelGroups, type MessageModel } from "@/lib/message-templates/models"
import { useMemo } from "react"

/**
 * Gallery of the pre-defined models. Picking one loads a COPY into the editor — the model itself
 * is fixed in code and is never changed by what the user edits afterwards.
 */
export function ModelPickerDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (model: MessageModel) => void
}) {
  const groups = useMemo(() => (open ? messageModelGroups() : []), [open])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Usar um modelo</DialogTitle>
          <DialogDescription>
            O modelo é copiado para este template: você pode alterar à vontade e o modelo original continua intacto.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-5">
          {groups.map((group) => (
            <section key={group.label} className="space-y-2">
              <h3 className="text-sm font-semibold">{group.label}</h3>
              <ul className="space-y-2">
                {group.models.map((model) => (
                  <li key={model.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-medium">{model.name}</p>
                      <p className="text-xs text-muted-foreground">{model.description}</p>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="outline">{MESSAGE_CHANNEL_LABELS[model.channel]}</Badge>
                        {model.scope === "ALL_CLIENTS" && (
                          <Badge variant="outline">{MESSAGE_SCOPE_LABELS[model.scope]}</Badge>
                        )}
                        {model.usageThresholds.map((t) => (
                          <Badge key={t} variant="secondary">
                            Avisa em {t}%
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => onPick(model)}>
                      <Copy className="mr-2 h-4 w-4" /> Usar este modelo
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
