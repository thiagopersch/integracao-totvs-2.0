"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Building2, UserPlus } from "lucide-react"
import { createOrganization, linkUserToOrganization } from "@/actions/admin/organizations"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/lib/toast"

const ROLES = [
  { value: "ADMIN", label: "Administrador" },
  { value: "MANAGER", label: "Gerente" },
  { value: "USER", label: "Usuário" },
]

export function NewOrganizationButton() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [document, setDocument] = useState("")
  const [saving, setSaving] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    const result = await createOrganization({ name, document })
    setSaving(false)
    if (!result.success) return toast.error(result.error)
    toast.success("Organização criada. Vincule um administrador a ela.")
    setOpen(false)
    router.push(`/admin/organizations/${result.id}`)
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Building2 /> Nova organização
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova organização</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="organization-name">Nome</FieldLabel>
              <Input id="organization-name" value={name} maxLength={155} required minLength={3} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="organization-document">CNPJ (opcional)</FieldLabel>
              <Input id="organization-document" value={document} maxLength={20} onChange={(e) => setDocument(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                Criar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function LinkUserButton({ organizationId }: { organizationId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState("ADMIN")
  const [saving, setSaving] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    const result = await linkUserToOrganization({ organizationId, email, role })
    setSaving(false)
    if (!result.success) return toast.error(result.error)
    toast.success("Conta vinculada à organização")
    setEmail("")
    setOpen(false)
    router.refresh()
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus /> Vincular usuário
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vincular usuário</DialogTitle>
            <DialogDescription>
              Dá a uma conta que já existe o acesso a esta organização. A senha continua a mesma e não é exibida.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="link-email">E-mail da conta</FieldLabel>
              <Input id="link-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Perfil nesta organização</FieldLabel>
              <Select items={ROLES} value={role} onValueChange={(v) => setRole(v ?? "USER")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                Vincular
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
