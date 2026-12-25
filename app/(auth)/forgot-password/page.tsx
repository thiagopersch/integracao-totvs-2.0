import { Suspense } from "react"
import { connection } from "next/server"
import Link from "next/link"
import { KeyRound } from "lucide-react"
import { AuthCard } from "@/components/shared/auth-card"
import { Skeleton } from "@/components/ui/skeleton"
import { securitySettingsService } from "@/services/security-settings.service"
import { ForgotPasswordForm } from "./forgot-password-form"

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      icon={<KeyRound className="h-8 w-8 text-primary" />}
      title="Esqueci minha senha"
      description="Informe o e-mail da sua conta para receber o link de redefinição"
    >
      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <Content />
      </Suspense>
      <p className="mt-4 text-center text-sm">
        <Link href="/login" className="text-primary hover:underline">
          Voltar para o login
        </Link>
      </p>
    </AuthCard>
  )
}

async function Content() {
  await connection()
  const [forgotPasswordEnabled, { resetTokenTtlMinutes }] = await Promise.all([
    securitySettingsService.forgotPasswordAvailable(),
    securitySettingsService.get(),
  ])
  if (!forgotPasswordEnabled) {
    return (
      <p className="text-center text-sm text-muted-foreground">
        A redefinição de senha pelo próprio usuário está desativada. Peça ao administrador do sistema.
      </p>
    )
  }
  return <ForgotPasswordForm ttlMinutes={resetTokenTtlMinutes} />
}
