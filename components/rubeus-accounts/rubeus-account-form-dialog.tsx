"use client"

import { useState } from "react"
import { KeyRound, Loader2 } from "lucide-react"
import { createRubeusCredential, updateRubeusCredential } from "@/actions/admin/rubeus-credentials"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/lib/toast"
import type { RubeusAccountRow } from "./shared"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Account being edited; absent when creating. The parent remounts the dialog (`key`) per opening. */
  account?: RubeusAccountRow
  onSaved: () => void
}

export function RubeusAccountFormDialog({ open, onOpenChange, account, onSaved }: Props) {
  const [name, setName] = useState(account?.name ?? "")
  const [email, setEmail] = useState(account?.email ?? "")
  // Never prefilled: the saved password does not come back to the browser.
  const [password, setPassword] = useState("")
  const [isActive, setIsActive] = useState(account?.isActive ?? true)
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    setSaving(true)
    const payload = { name, email, isActive, ...(password ? { password } : {}) }
    const result = account ? await updateRubeusCredential(account.id, payload) : await createRubeusCredential({ ...payload, password })
    setSaving(false)
    setPassword("")
    if (!result.success) {
      toast.error(result.error || "Erro ao salvar a conta Rubeus")
      return
    }
    toast.success(account ? "Conta Rubeus atualizada" : "Conta Rubeus cadastrada")
    onOpenChange(false)
    onSaved()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4" /> {account ? "Editar conta Rubeus" : "Nova conta Rubeus"}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <Field>
            <FieldLabel htmlFor="rc-name">Nome</FieldLabel>
            <Input id="rc-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Suporte — conta principal" />
          </Field>
          <Field>
            <FieldLabel htmlFor="rc-email">E-mail da Rubeus</FieldLabel>
            <Input id="rc-email" type="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <Field>
            <FieldLabel htmlFor="rc-password">Senha da Rubeus</FieldLabel>
            <PasswordInput id="rc-password" value={password} onChange={setPassword} autoComplete="new-password" />
            <FieldDescription>
              {account
                ? "Deixe em branco para manter a senha salva."
                : "Fica criptografada no servidor e nunca é exibida de novo. Contas com autenticação de dois fatores não são suportadas."}
            </FieldDescription>
          </Field>
          <div className="flex items-center gap-2">
            <Switch id="rc-active" checked={isActive} onCheckedChange={setIsActive} />
            <Label htmlFor="rc-active">Ativa</Label>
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
