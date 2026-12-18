"use client"

import { useState } from "react"
import { KeyRound, Loader2 } from "lucide-react"
import { createRubeusCrmChannel, updateRubeusCrmChannel } from "@/actions/admin/rubeus-crm-channels"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/lib/toast"
import type { ChannelRow } from "./channel-types"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId: string
  /** Channel being edited; absent when creating. The parent remounts the dialog (`key`) per opening. */
  channel?: ChannelRow
  onSaved: () => void
}

export function ChannelFormDialog({ open, onOpenChange, clientId, channel, onSaved }: Props) {
  const [name, setName] = useState(channel?.name ?? "")
  const [origem, setOrigem] = useState(channel ? String(channel.origem) : "")
  // Never prefilled: the saved token does not come back to the browser, only its mask.
  const [token, setToken] = useState("")
  const [isActive, setIsActive] = useState(channel?.isActive ?? true)
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    setSaving(true)
    const payload = { name, origem, isActive, ...(token ? { token } : {}) }
    const result = channel ? await updateRubeusCrmChannel(channel.id, payload) : await createRubeusCrmChannel({ ...payload, clientId, token })
    setSaving(false)
    setToken("")
    if (!result.success) {
      toast.error(result.error || "Erro ao salvar o canal")
      return
    }
    toast.success(channel ? "Canal atualizado" : "Canal cadastrado")
    onOpenChange(false)
    onSaved()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4" /> {channel ? "Editar canal" : "Novo canal"}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <Field>
            <FieldLabel htmlFor="ch-name">Nome</FieldLabel>
            <Input id="ch-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Integração de leitura" />
          </Field>
          <Field>
            <FieldLabel htmlFor="ch-origem">Origem/Canal</FieldLabel>
            <Input id="ch-origem" inputMode="numeric" value={origem} maxLength={10} onChange={(e) => setOrigem(e.target.value.replace(/\D/g, ""))} />
            <FieldDescription>Número da origem cadastrada no CRM para esta integração.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="ch-token">Token</FieldLabel>
            <PasswordInput id="ch-token" value={token} onChange={setToken} autoComplete="new-password" placeholder={channel ? channel.tokenMask : undefined} />
            <FieldDescription>
              {channel
                ? "Deixe em branco para manter o token salvo."
                : "Fica criptografado no servidor e nunca é exibido de novo, só mascarado (últimos 4 caracteres)."}
            </FieldDescription>
          </Field>
          <div className="flex items-center gap-2">
            <Switch id="ch-active" checked={isActive} onCheckedChange={setIsActive} />
            <Label htmlFor="ch-active">Ativo</Label>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
