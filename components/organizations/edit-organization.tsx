"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Pencil } from "lucide-react"
import { saveOrganizationBranding, updateOrganization } from "@/actions/admin/organizations"
import { StatusSwitch } from "@/components/shared/status-switch"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { THEME_COLOR_KEYS, THEME_COLOR_LABELS } from "@/constants/theme-colors"
import type { Branding } from "@/lib/branding"
import { formatDocument, formatPhone } from "@/lib/masks"
import { shrinkImage } from "@/lib/shrink-image"
import { toast } from "@/lib/toast"
import type { OrganizationContact } from "@/schemas/organization.schema"

type Initial = OrganizationContact & { name: string; slug: string; document: string; plan: string; status: boolean }

const COLORS = THEME_COLOR_KEYS.map((value) => ({ value, label: THEME_COLOR_LABELS[value] }))

export function EditOrganizationButton({ organizationId, initial, brand }: { organizationId: string; initial: Initial; brand: Branding }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Pencil /> Editar dados
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar organização</DialogTitle>
          </DialogHeader>
          {/* Mounted only while open: every opening starts from what is saved. */}
          {open && <EditForm organizationId={organizationId} initial={initial} brand={brand} onClose={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

function EditForm({ organizationId, initial, brand, onClose }: { organizationId: string; initial: Initial; brand: Branding; onClose: () => void }) {
  const router = useRouter()
  const [values, setValues] = useState(initial)
  const [brandName, setBrandName] = useState(brand.name)
  const [color, setColor] = useState<string>(brand.color)
  const [logo, setLogo] = useState<File | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof Initial>(key: K, value: Initial[K]) => setValues((current) => ({ ...current, [key]: value }))
  const text = (key: Exclude<keyof Initial, "status">, label: string, props: React.ComponentProps<typeof Input> = {}, mask?: (value: string) => string) => (
    <Field>
      <FieldLabel htmlFor={`organization-${key}`}>{label}</FieldLabel>
      <Input id={`organization-${key}`} value={values[key]} onChange={(e) => set(key, mask ? mask(e.target.value) : e.target.value)} {...props} />
    </Field>
  )

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const result = await updateOrganization(organizationId, {
        name: values.name,
        slug: values.slug,
        document: values.document,
        plan: values.plan,
        status: values.status,
        legalName: values.legalName,
        email: values.email,
        phone: values.phone,
        responsible: values.responsible,
        site: values.site,
        address: values.address,
      })
      if (!result.success) return toast.error(result.error)

      // Identity is only written when something in it changed.
      if (brandName !== brand.name || color !== brand.color || logo || removeLogo) {
        const form = new FormData()
        form.append("name", brandName)
        form.append("color", color)
        form.append("removeLogo", String(removeLogo))
        if (logo) form.append("logo", logo)
        const saved = await saveOrganizationBranding(organizationId, form)
        if (!saved.success) return toast.error(saved.error)
      }
      toast.success("Organização atualizada")
      onClose()
      // Name, colors and logo are drawn by the layout.
      router.refresh()
    } catch {
      toast.error("Não foi possível salvar. Verifique a conexão ou use uma imagem menor.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogBody>
        <Tabs defaultValue="data">
          <TabsList className="w-full">
            <TabsTrigger value="data" className="flex-1">Cadastro</TabsTrigger>
            <TabsTrigger value="contact" className="flex-1">Contato</TabsTrigger>
            <TabsTrigger value="brand" className="flex-1">Identidade visual</TabsTrigger>
          </TabsList>
          <TabsContent value="data" className="mt-4 space-y-4">
            <StatusSwitch id="organization-status" checked={values.status} onCheckedChange={(v) => set("status", v)} />
            {!values.status && <p className="text-xs text-muted-foreground">Ninguém entra em uma organização desativada.</p>}
            {text("name", "Nome", { required: true, maxLength: 155 })}
            {text("legalName", "Razão social", { maxLength: 155 })}
            {text("document", "CPF/CNPJ", { maxLength: 18 }, formatDocument)}
            {text("slug", "Identificador", { required: true, maxLength: 60 })}
            {text("plan", "Plano", { required: true, maxLength: 30 })}
          </TabsContent>
          <TabsContent value="contact" className="mt-4 space-y-4">
            {text("responsible", "Responsável", { maxLength: 155 })}
            {text("email", "E-mail", { type: "email" })}
            {text("phone", "Telefone", { maxLength: 15 }, formatPhone)}
            {text("site", "Site", { type: "url", placeholder: "https://" })}
            {text("address", "Endereço", { maxLength: 255 })}
          </TabsContent>
          <TabsContent value="brand" className="mt-4 space-y-4">
            <Field>
              <FieldLabel htmlFor="organization-brand-name">Nome no menu</FieldLabel>
              <Input id="organization-brand-name" value={brandName} maxLength={60} onChange={(e) => setBrandName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Cor</FieldLabel>
              <Select items={COLORS} value={color} onValueChange={(v) => setColor(v ?? "default")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COLORS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="organization-logo">Logotipo</FieldLabel>
              <input
                id="organization-logo"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="text-sm"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  setLogo(file ? await shrinkImage(file) : null)
                }}
              />
              <FieldDescription>PNG, JPG, WebP ou SVG, até 2 MB.</FieldDescription>
              {brand.logoUrl && !removeLogo && (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={brand.logoUrl} alt="Logotipo atual" className="h-10 max-w-48 object-contain" />
                  <Button type="button" variant="outline" size="sm" onClick={() => setRemoveLogo(true)}>
                    Remover logotipo
                  </Button>
                </div>
              )}
            </Field>
          </TabsContent>
        </Tabs>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
