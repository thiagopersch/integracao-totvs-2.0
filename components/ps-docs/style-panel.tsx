"use client"

import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FONT_OPTIONS, type StyleConfig } from "@/lib/ps-docs/types"

interface StylePanelProps {
  style: StyleConfig
  onChange: (style: StyleConfig) => void
}

type FontKey = "titleFont" | "bodyFont"

const FONTS: { key: FontKey; label: string }[] = [
  { key: "titleFont", label: "Fonte do título" },
  { key: "bodyFont", label: "Fonte do corpo de texto" },
]

const COLORS: { key: "title1Color" | "title2Color" | "title3Color" | "textColor"; label: string }[] = [
  { key: "title1Color", label: "Título 1" },
  { key: "title2Color", label: "Título 2" },
  { key: "title3Color", label: "Título 3" },
  { key: "textColor", label: "Texto normal" },
]

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-md border p-4">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  )
}

export function StylePanel({ style, onChange }: StylePanelProps) {
  function update<K extends keyof StyleConfig>(key: K, value: StyleConfig[K]) {
    onChange({ ...style, [key]: value })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Estilização</CardTitle>
        <p className="text-xs text-muted-foreground">Vale para toda a documentação (portal e processos seletivos).</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4">
          <Section title="Fontes">
            <div className="grid grid-cols-1 gap-3">
              {FONTS.map(({ key, label }) => (
                <Field key={key}>
                  <FieldLabel htmlFor={key}>{label}</FieldLabel>
                  <Select value={style[key]} onValueChange={(v) => v && update(key, v)}>
                    <SelectTrigger id={key} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FONT_OPTIONS.map((font) => (
                        <SelectItem key={font} value={font}>
                          {font}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ))}
            </div>
          </Section>

          <Section title="Cores">
            <div className="grid grid-cols-2 gap-3">
              {COLORS.map(({ key, label }) => (
                <Field key={key}>
                  <FieldLabel htmlFor={key}>{label}</FieldLabel>
                  <Input id={key} type="color" value={style[key]} onChange={(e) => update(key, e.target.value)} />
                </Field>
              ))}
            </div>
          </Section>
        </div>

        <Section title="Preview">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <FieldLabel htmlFor="followAppTheme">Usar o mesmo tema do app no preview da documentação</FieldLabel>
              <p className="text-xs text-muted-foreground">
                Desligado: o preview é sempre claro, independente do tema do app.
              </p>
            </div>
            <Switch
              id="followAppTheme"
              checked={!!style.followAppTheme}
              onCheckedChange={(v) => update("followAppTheme", v)}
            />
          </div>
        </Section>

        <p className="text-xs text-muted-foreground">
          Prévia, .html, .docx e cópia para o Google Docs seguem o padrão RB-33; fontes e cores são ajustáveis. O
          Markdown não tem estilo.
        </p>
      </CardContent>
    </Card>
  )
}
