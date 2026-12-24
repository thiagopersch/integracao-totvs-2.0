"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { ActionBar } from "@/components/shared/action-bar"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Card, CardContent } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { saveSecuritySettings } from "@/actions/admin/security-settings"

type SecuritySettings = {
  bcryptSaltRounds: number
  loginPerAccountMaxAttempts: number
  loginPerAccountWindowMinutes: number
  passwordMinLength: number
}

type Limits = Record<keyof SecuritySettings, { min: number; max: number }>

interface SecuritySettingsClientProps {
  initialSettings: SecuritySettings
  limits: Limits
}

export function SecuritySettingsClient({ initialSettings, limits }: SecuritySettingsClientProps) {
  const [form, setForm] = useState<Record<keyof SecuritySettings, string>>({
    bcryptSaltRounds: String(initialSettings.bcryptSaltRounds),
    loginPerAccountMaxAttempts: String(initialSettings.loginPerAccountMaxAttempts),
    loginPerAccountWindowMinutes: String(initialSettings.loginPerAccountWindowMinutes),
    passwordMinLength: String(initialSettings.passwordMinLength),
  })
  const [loading, setLoading] = useState(false)

  function update(key: keyof SecuritySettings, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    const formData = new FormData()
    for (const key of Object.keys(form) as (keyof SecuritySettings)[]) formData.append(key, form[key])

    const result = await saveSecuritySettings(formData)
    if (result.success) {
      toast.success("Configuração de segurança salva")
      setForm({
        bcryptSaltRounds: String(result.settings.bcryptSaltRounds),
        loginPerAccountMaxAttempts: String(result.settings.loginPerAccountMaxAttempts),
        loginPerAccountWindowMinutes: String(result.settings.loginPerAccountWindowMinutes),
        passwordMinLength: String(result.settings.passwordMinLength),
      })
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Regras de autenticação aplicadas a toda a plataforma (não só esta organização). Um valor fora do intervalo
        permitido é ajustado automaticamente para o limite mais próximo ao salvar.
      </p>

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="bcryptSaltRounds">Custo do hash de senha (bcrypt)</FieldLabel>
              <Input
                id="bcryptSaltRounds"
                type="number"
                min={limits.bcryptSaltRounds.min}
                max={limits.bcryptSaltRounds.max}
                value={form.bcryptSaltRounds}
                onChange={(e) => update("bcryptSaltRounds", e.target.value)}
              />
              <FieldDescription>
                Entre {limits.bcryptSaltRounds.min} e {limits.bcryptSaltRounds.max}. Mais alto é mais seguro, porém mais
                lento para gerar e conferir senhas; só afeta senhas criadas depois da mudança.
              </FieldDescription>
            </Field>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="loginPerAccountMaxAttempts">Tentativas de login por conta</FieldLabel>
                <Input
                  id="loginPerAccountMaxAttempts"
                  type="number"
                  min={limits.loginPerAccountMaxAttempts.min}
                  max={limits.loginPerAccountMaxAttempts.max}
                  value={form.loginPerAccountMaxAttempts}
                  onChange={(e) => update("loginPerAccountMaxAttempts", e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="loginPerAccountWindowMinutes">Janela (minutos)</FieldLabel>
                <Input
                  id="loginPerAccountWindowMinutes"
                  type="number"
                  min={limits.loginPerAccountWindowMinutes.min}
                  max={limits.loginPerAccountWindowMinutes.max}
                  value={form.loginPerAccountWindowMinutes}
                  onChange={(e) => update("loginPerAccountWindowMinutes", e.target.value)}
                />
              </Field>
            </div>
            <FieldDescription>
              Tentativas de senha erradas aceitas para uma mesma conta, de qualquer IP, dentro da janela. Depois disso,
              o login dessa conta fica bloqueado até a janela passar.
            </FieldDescription>

            <Field>
              <FieldLabel htmlFor="passwordMinLength">Tamanho mínimo de senha</FieldLabel>
              <Input
                id="passwordMinLength"
                type="number"
                min={limits.passwordMinLength.min}
                max={limits.passwordMinLength.max}
                value={form.passwordMinLength}
                onChange={(e) => update("passwordMinLength", e.target.value)}
              />
              <FieldDescription>
                Mínimo de {limits.passwordMinLength.min} caracteres (já exigido pelo formulário). Só pode ser aumentado.
              </FieldDescription>
            </Field>

            <ActionBar>
              <Button type="submit" disabled={loading}>
                {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Salvar
              </Button>
            </ActionBar>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
