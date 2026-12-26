"use client"

import { useState } from "react"
import { saveBranding } from "@/actions/admin/branding"
import { ActionBar } from "@/components/shared/action-bar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { THEME_COLOR_KEYS, THEME_COLOR_LABELS } from "@/constants/theme-colors"
import { DEFAULT_BRANDING, type Branding } from "@/lib/branding"
import { shrinkImage } from "@/lib/shrink-image"
import { toast } from "@/lib/toast"

const COLORS = THEME_COLOR_KEYS.map((value) => ({ value, label: THEME_COLOR_LABELS[value] }))

export function BrandingCard({ initial, isPrimary }: { initial: Branding; isPrimary: boolean }) {
  const [branding, setBranding] = useState(initial)
  const [name, setName] = useState(initial.name)
  const [color, setColor] = useState<string>(initial.color)
  const [logo, setLogo] = useState<File | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [saving, setSaving] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData()
    data.append("name", name)
    data.append("color", color)
    data.append("removeLogo", String(removeLogo))
    if (logo) data.append("logo", logo)
    setSaving(true)
    const result = await saveBranding(data)
      .catch(() => ({ success: false as const, error: "Não foi possível enviar. Verifique a conexão ou use uma imagem menor." }))
    setSaving(false)
    if (!result.success) return toast.error(result.error)
    setBranding(result.branding)
    setName(result.branding.name)
    setLogo(null)
    setRemoveLogo(false)
    form.reset()
    toast.success("Identidade visual atualizada")
    // Menu logo and colors are drawn by the layout.
    window.location.reload()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Identidade visual</CardTitle>
        <CardDescription>
          Nome, logotipo e cor desta organização no painel{isPrimary ? " e na tela de login" : ""}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="branding-name">Nome</FieldLabel>
            <Input id="branding-name" value={name} maxLength={60} placeholder={DEFAULT_BRANDING.name} onChange={(e) => setName(e.target.value)} />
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
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="branding-logo">Logotipo</FieldLabel>
            <input
              id="branding-logo"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="text-sm"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                setLogo(file ? await shrinkImage(file) : null)
              }}
            />
            <FieldDescription>PNG, JPG, WebP ou SVG, até 2 MB.</FieldDescription>
            {branding.logoUrl && !removeLogo && (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={branding.logoUrl} alt="Logotipo atual" className="h-10 max-w-48 object-contain" />
                <Button type="button" variant="outline" size="sm" onClick={() => setRemoveLogo(true)}>
                  Remover logotipo
                </Button>
              </div>
            )}
          </Field>
          <ActionBar className="sm:col-span-2">
            <Button type="submit" disabled={saving}>
              Salvar identidade visual
            </Button>
          </ActionBar>
        </form>
      </CardContent>
    </Card>
  )
}
