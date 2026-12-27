"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react"
import { checkResetToken, resetPasswordWithToken } from "@/actions/auth/forgot-password"
import { resetPasswordSchema, type ResetPasswordInput } from "@/schemas/auth.schema"
import { AuthCard } from "@/components/shared/auth-card"
import { Button } from "@/components/ui/button"
import { PasswordInput } from "@/components/ui/password-input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/lib/toast"

type Status = "checking" | "ready" | "invalid" | "done"

export default function ResetByLinkPage() {
  const [status, setStatus] = useState<Status>("checking")
  const [token, setToken] = useState("")

  // The token comes in the URL fragment, which only the browser can read.
  useEffect(() => {
    async function check() {
      const value = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? ""
      setToken(value)
      try {
        const { valid } = value ? await checkResetToken(value) : { valid: false }
        setStatus(valid ? "ready" : "invalid")
      } catch {
        setStatus("invalid")
      }
    }
    void check()
    window.addEventListener("hashchange", check)
    return () => window.removeEventListener("hashchange", check)
  }, [])

  return (
    <AuthCard
      icon={<KeyRound className="h-8 w-8 text-primary" />}
      title="Redefinir senha"
      description="Defina a nova senha da sua conta"
    >
      {status === "checking" && <Skeleton className="h-40 w-full" />}
      {status === "invalid" && (
        <div role="alert" className="space-y-4 text-center text-sm">
          <p>Este link é inválido, já foi usado ou expirou.</p>
          <Button className="w-full" nativeButton={false} render={<Link href="/forgot-password" />}>
            Pedir um novo link
          </Button>
        </div>
      )}
      {status === "done" && (
        <div role="status" className="space-y-4 text-center text-sm">
          <CheckCircle2 className="mx-auto h-8 w-8 text-primary" />
          <p>Senha redefinida. Entre com a nova senha.</p>
          {/* A full navigation: any session left in this browser is no longer valid. */}
          {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito: a sessão mudou */}
          <Button className="w-full" onClick={() => window.location.assign("/login")}>
            Ir para o login
          </Button>
        </div>
      )}
      {status === "ready" && <ResetForm token={token} onDone={() => setStatus("done")} />}
    </AuthCard>
  )
}

function ResetForm({ token, onDone }: { token: string; onDone: () => void }) {
  const [loading, setLoading] = useState(false)
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  })

  async function onSubmit(data: ResetPasswordInput) {
    setLoading(true)
    try {
      const result = await resetPasswordWithToken({ token, ...data })
      if (result.success) {
        // The token is spent: drop it from the address bar and the history entry.
        window.history.replaceState(null, "", window.location.pathname)
        onDone()
        return
      }
      toast.error(result.error)
    } catch {
      toast.error("Erro ao redefinir a senha")
    }
    setLoading(false)
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {(["newPassword", "confirmPassword"] as const).map((name) => (
        <Field key={name}>
          <FieldLabel htmlFor={name}>{name === "newPassword" ? "Nova senha" : "Confirmar nova senha"}</FieldLabel>
          <Controller
            control={control}
            name={name}
            render={({ field }) => (
              <PasswordInput
                id={name}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                autoComplete="new-password"
                aria-invalid={!!errors[name]}
                showStrength={name === "newPassword"}
              />
            )}
          />
          <FieldError errors={[errors[name]]} />
        </Field>
      ))}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
        Salvar nova senha
      </Button>
    </form>
  )
}
