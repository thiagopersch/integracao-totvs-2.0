"use client"

import { useState } from "react"
import { Loader2, MailCheck } from "lucide-react"
import { requestPasswordReset } from "@/actions/auth/forgot-password"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"

export function ForgotPasswordForm({ ttlMinutes }: { ttlMinutes: number }) {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [sent, setSent] = useState(false)

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    setError(undefined)
    try {
      const result = await requestPasswordReset(email)
      if (result.success) setSent(true)
      else setError(result.error)
    } catch {
      setError("Não foi possível enviar o pedido. Tente novamente.")
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <div role="status" className="space-y-2 text-center text-sm">
        <MailCheck className="mx-auto h-8 w-8 text-primary" />
        <p>Se houver uma conta ativa com este e-mail, enviamos um link para redefinir a senha.</p>
        <p className="text-muted-foreground">O link vale por {ttlMinutes} minuto(s). Confira também o spam.</p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field>
        <FieldLabel htmlFor="email">E-mail</FieldLabel>
        <Input
          id="email"
          type="email"
          required
          autoFocus
          autoComplete="email"
          placeholder="seu@email.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={!!error}
        />
        <FieldError errors={error ? [{ message: error }] : []} />
      </Field>
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
        Enviar link
      </Button>
    </form>
  )
}
