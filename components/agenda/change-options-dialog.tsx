"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import type { EventScope } from "@/schemas/agenda.schema"

export type SendUpdates = "all" | "none"

export type ChangeRequest = {
  kind: "save" | "delete"
  recurring: boolean
  /** false when the repetition changed: one occurrence can't have its own rule. */
  allowThis: boolean
  guests: boolean
  confirm: (scope: EventScope, sendUpdates: SendUpdates) => void
}

const SCOPES: { value: EventScope; label: string }[] = [
  { value: "this", label: "Só este evento" },
  { value: "following", label: "Este e os próximos" },
  { value: "all", label: "Todos os eventos da série" },
]

/** The questions asked before saving or deleting: which occurrences, and whether to e-mail guests. */
export function ChangeOptionsDialog({
  request,
  busy,
  onClose,
}: {
  request: ChangeRequest | null
  busy: boolean
  onClose: () => void
}) {
  const [picked, setPicked] = useState<EventScope | null>(null)
  const scopes = SCOPES.filter((scope) => request?.allowThis || scope.value !== "this")
  const scope = scopes.find((option) => option.value === picked)?.value ?? scopes[0]?.value ?? "this"
  const remove = request?.kind === "delete"

  const close = () => {
    setPicked(null)
    onClose()
  }
  const confirm = (sendUpdates: SendUpdates) => request?.confirm(request.recurring ? scope : "this", sendUpdates)

  return (
    <Dialog open={!!request} dirty={false} onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{remove ? "Excluir evento" : "Salvar evento"}</DialogTitle>
          <DialogDescription>
            {request?.guests
              ? "Este evento tem convidados. O Google pode avisá-los por e-mail."
              : remove
                ? "O evento sai da sua agenda do Google."
                : "Escolha quais eventos mudam."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {request?.recurring && (
            <RadioGroup value={scope} onValueChange={(value) => setPicked(value as EventScope)}>
              {scopes.map((option) => (
                <div key={option.value} className="flex items-center gap-2">
                  <RadioGroupItem id={`scope-${option.value}`} value={option.value} />
                  <Label htmlFor={`scope-${option.value}`}>{option.label}</Label>
                </div>
              ))}
            </RadioGroup>
          )}
          {request?.recurring && scope === "following" && !remove && (
            <p className="text-xs text-muted-foreground">
              A série é dividida em duas. Alterações feitas à mão em ocorrências posteriores podem se perder.
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={close}>
            Voltar
          </Button>
          {request?.guests && (
            <Button variant="outline" disabled={busy} onClick={() => confirm("none")}>
              {remove ? "Excluir sem avisar" : "Salvar sem avisar"}
            </Button>
          )}
          <Button
            variant={remove ? "destructive" : "default"}
            disabled={busy}
            onClick={() => confirm(request?.guests ? "all" : "none")}
          >
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {request?.guests ? (remove ? "Excluir e avisar" : "Salvar e avisar") : remove ? "Excluir" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
