"use client"

import { useState } from "react"
import { Building2, Loader2 } from "lucide-react"
import { logoutAction } from "@/actions/auth/login"
import { switchOrganization } from "@/actions/auth/organization"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/lib/toast"
import type { OrganizationOption } from "@/queries/organizations"

export function SelectOrganization({ organizations }: { organizations: OrganizationOption[] }) {
  const [chosen, setChosen] = useState<string | null>(null)

  async function choose(id: string) {
    setChosen(id)
    const result = await switchOrganization(id)
    if (!result.success) {
      setChosen(null)
      return toast.error(result.error)
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito: a sessão mudou
    window.location.assign("/")
  }

  async function leave() {
    await logoutAction()
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito: a sessão mudou
    window.location.assign("/login")
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="text-center">
          <CardTitle className="text-xl font-bold">Escolha a organização</CardTitle>
          <CardDescription>Sua conta tem acesso a mais de uma. Dá para trocar depois, na barra do topo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {organizations.map((organization) => (
            <Button key={organization.id} variant="outline" className="h-auto w-full justify-start py-3" disabled={chosen !== null} onClick={() => choose(organization.id)}>
              {chosen === organization.id ? <Loader2 className="animate-spin" /> : <Building2 />}
              <span className="truncate">{organization.name}</span>
            </Button>
          ))}
          <Button variant="ghost" size="sm" className="w-full" onClick={leave}>
            Sair
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
