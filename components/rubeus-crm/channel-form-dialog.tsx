"use client"

import { useState } from "react"
import { KeyRound, Loader2 } from "lucide-react"
import { createRubeusCrmChannel, updateRubeusCrmChannel } from "@/actions/admin/rubeus-crm-channels"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { NO_CRM_LINK } from "@/lib/rubeus-crm/link"
import { toast } from "@/lib/toast"
import type { ChannelRow } from "./channel-types"
import { StatusSwitch } from "@/components/shared/status-switch"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId: string
  /** Active branches of the client. Empty = the client has none: no branch field, channel stays at client level. */
  branches: { id: string; name: string; code: string | null; crms: { id: string; name: string }[] }[]
  /** Channel being edited; absent when creating. The parent remounts the dialog (`key`) per opening. */
  channel?: ChannelRow
  onSaved: () => void
}

export function ChannelFormDialog({ open, onOpenChange, clientId, branches, channel, onSaved }: Props) {
  const hasBranches = branches.length > 0
  const [branchId, setBranchId] = useState(channel?.branchId ?? "")
  const [pickedCrm, setCrmId] = useState(channel?.crmId ?? "")
  const [name, setName] = useState(channel?.name ?? "")
  const [origem, setOrigem] = useState(channel ? String(channel.origem) : "")
  // Never prefilled: the saved token does not come back to the browser, only its mask.
  const [token, setToken] = useState("")
  const [isActive, setIsActive] = useState(channel?.isActive ?? true)
  const [saving, setSaving] = useState(false)
  const branchItems = branches.map((b) => ({ value: b.id, label: b.code ? `${b.name} (${b.code})` : b.name }))

  const crms = branches.find((b) => b.id === branchId)?.crms ?? []
  const crmItems = crms.map((c) => ({ value: c.id, label: c.name }))
  const crmId = crms.some((c) => c.id === pickedCrm) ? pickedCrm : crms.length === 1 ? crms[0].id : ""

  async function handleSave() {
    if (hasBranches && !branchId) {
      toast.error("Selecione a filial a que este token/origem pertence")
      return
    }
    if (crms.length > 1 && !crmId) {
      toast.error("Selecione o CRM da filial a que este token/origem pertence")
      return
    }
    setSaving(true)
    const payload = { name, origem, isActive, branchId: hasBranches ? branchId : null, crmId: crmId || null, ...(token ? { token } : {}) }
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
          {hasBranches && (
            <Field>
              <FieldLabel>Filial</FieldLabel>
              <Select items={branchItems} value={branchId} onValueChange={(v) => v && setBranchId(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione a filial" />
                </SelectTrigger>
                <SelectContent>
                  {branchItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Este cliente tem filiais: o token e a origem valem para a filial escolhida.</FieldDescription>
            </Field>
          )}
          {branchId && crms.length === 0 && <p className="text-sm text-destructive">{NO_CRM_LINK} nesta filial. Cadastre em Cadastros › Filiais.</p>}
          {crms.length > 0 && (
            <Field>
              <FieldLabel>CRM</FieldLabel>
              <Select items={crmItems} value={crmId || null} onValueChange={(v) => v && setCrmId(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione o CRM" />
                </SelectTrigger>
                <SelectContent>
                  {crmItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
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
          <StatusSwitch id="ch-active" checked={isActive} onCheckedChange={setIsActive} />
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
