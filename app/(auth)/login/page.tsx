"use client"

import { useState } from "react"
import Link from "next/link"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { loginAction } from "@/actions/auth/login"
import { loginSchema, type LoginInput } from "@/schemas/auth.schema"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/lib/toast"
import { Loader2, LogIn } from "lucide-react"

export default function LoginPage() {
  const [loading, setLoading] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  })

  async function onSubmit(data: LoginInput) {
    setLoading(true)
    const formData = new FormData()
    formData.append("email", data.email)
    formData.append("password", data.password)

    const result = await loginAction(formData)

    if (result.success) {
      toast.success("Login realizado com sucesso!")
      // A full navigation, not router.push — the session was established server-side (this
      // page's signIn runs inside a Server Action), so the client's SessionProvider has no way
      // to know about it without a hard reload; a soft push would leave every permission-gated
      // component (sidebar, DataTable actions) reading the previous session until something else
      // happened to trigger a refetch.
      window.location.assign("/dashboard")
    } else {
      toast.error(result.error ?? "Erro ao fazer login")
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-zinc-100 to-zinc-200 dark:from-zinc-900 dark:to-zinc-800 p-4">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="text-center space-y-2">
          <div className="mx-auto bg-primary/10 p-3 rounded-full w-fit">
            <LogIn className="h-8 w-8 text-primary" />
          </div>
          <CardTitle className="text-xl md:text-2xl font-bold">Integração TOTVS RM</CardTitle>
          <CardDescription>Faça login para acessar o painel</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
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
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Entrar
            </Button>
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
