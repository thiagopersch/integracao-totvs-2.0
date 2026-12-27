"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { loginAction } from "@/actions/auth/login"
import { loginSchema, type LoginInput } from "@/schemas/auth.schema"
import type { TwoFactorMethod } from "@/lib/two-factor"
import type { Branding } from "@/lib/branding"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/lib/toast"
import { Loader2, LogIn } from "lucide-react"

export function LoginForm({ branding }: { branding: Branding }) {
  const [loading, setLoading] = useState(false)
  // Set once the password is accepted and the account asks for a second step.
  const [twoFactor, setTwoFactor] = useState<TwoFactorMethod | null>(null)
  const [code, setCode] = useState("")

  // The admin's color, only while this screen is up: after signing in each user's own applies.
  useEffect(() => {
    if (branding.color === "default") return
    const root = document.documentElement
    const previous = root.dataset.themeColor
    root.dataset.themeColor = branding.color
    return () => {
      if (previous === undefined) delete root.dataset.themeColor
      else root.dataset.themeColor = previous
    }
  }, [branding.color])

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  })

  async function onSubmit(data: LoginInput, codeByEmail = twoFactor === "email") {
    setLoading(true)
    const formData = new FormData()
    formData.append("email", data.email)
    formData.append("password", data.password)
    if (codeByEmail) formData.append("codeByEmail", "true")
    if (twoFactor && codeByEmail === (twoFactor === "email")) formData.append("code", code)

    const result = await loginAction(formData)

    if (result.success) {
      toast.success("Login realizado com sucesso!")
      // A full navigation, not router.push — the session was established server-side (this
      // page's signIn runs inside a Server Action), so the client's SessionProvider has no way
      // to know about it without a hard reload; a soft push would leave every permission-gated
      // component (sidebar, DataTable actions) reading the previous session until something else
      // happened to trigger a refetch.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito: a sessão mudou
      window.location.assign("/")
    } else {
      const second = "twoFactor" in result ? result.twoFactor : undefined
      if (second) {
        setTwoFactor(second.method)
        setCode("")
        if (second.problem === "required") {
          if (second.method === "email") toast.success("Enviamos um código para o seu e-mail.")
          setLoading(false)
          return
        }
      }
      toast.error(result.error ?? "Erro ao fazer login")
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-zinc-100 to-zinc-200 dark:from-zinc-900 dark:to-zinc-800 p-4">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="text-center space-y-2">
          {branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={branding.logoUrl} alt="" className="mx-auto h-16 max-w-56 object-contain" />
          ) : (
            <div className="mx-auto bg-primary/10 p-3 rounded-full w-fit">
              <LogIn className="h-8 w-8 text-primary" />
            </div>
          )}
          <CardTitle className="text-xl md:text-2xl font-bold break-words">{branding.name}</CardTitle>
          <CardDescription>Faça login para acessar o painel</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit((data) => onSubmit(data))} className="space-y-4">
            {twoFactor && (
              <>
                <Field>
                  <FieldLabel htmlFor="code">Código de verificação</FieldLabel>
                  <Input
                    id="code"
                    autoFocus
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  />
                  <p className="text-sm text-muted-foreground">
                    {twoFactor === "totp"
                      ? "Abra o aplicativo autenticador e digite os 6 números."
                      : "Digite os 6 números que enviamos para o seu e-mail."}
                  </p>
                </Field>
                <Button type="submit" className="w-full" disabled={loading || code.length !== 6}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Confirmar
                </Button>
                <div className="flex justify-between gap-2 text-sm">
                  <button type="button" className="text-primary hover:underline" onClick={() => setTwoFactor(null)}>
                    Voltar
                  </button>
                  {twoFactor === "totp" && (
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      disabled={loading}
                      onClick={handleSubmit((data) => onSubmit(data, true))}
                    >
                      Receber código por e-mail
                    </button>
                  )}
                </div>
              </>
            )}
            <div className={twoFactor ? "hidden" : "space-y-4"}>
            <Field>
              <FieldLabel htmlFor="email">E-mail</FieldLabel>
              <Input
                id="email"
                type="email"
                placeholder="seu@email.com"
                autoComplete="email"
                aria-invalid={!!errors.email}
                {...register("email")}
              />
              <FieldError errors={[errors.email]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Senha</FieldLabel>
              <Controller
                control={control}
                name="password"
                render={({ field }) => (
                  <PasswordInput
                    id="password"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    aria-invalid={!!errors.password}
                  />
                )}
              />
              <FieldError errors={[errors.password]} />
              <p className="text-right text-sm">
                <Link href="/forgot-password" className="text-primary hover:underline">
                  Esqueci minha senha
                </Link>
              </p>
            </Field>
            <Button type={twoFactor ? "button" : "submit"} className="w-full" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Entrar
            </Button>
            </div>
          </form>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            <a href="/privacidade" className="hover:underline">
              Política de Privacidade
            </a>
            {" · "}
            <a href="/termos" className="hover:underline">
              Termos de Serviço
            </a>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
