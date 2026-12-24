import { Suspense } from "react"
import { LoginForm } from "@/components/auth/login-form"
import { getBranding } from "@/queries/branding"

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <LoginContent />
    </Suspense>
  )
}

async function LoginContent() {
  return <LoginForm branding={await getBranding()} />
}
