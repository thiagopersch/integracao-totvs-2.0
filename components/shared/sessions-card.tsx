"use client"

import { useState } from "react"
import { signOutEverywhere } from "@/actions/sessions"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { ActionBar } from "@/components/shared/action-bar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"

export function SessionsCard({ logins }: { logins: { id: string; device: string; ip: string | null; at: string }[] }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function end() {
    setBusy(true)
    const result = await signOutEverywhere()
    if (!result.success) {
      setBusy(false)
      return toast.error(result.error)
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito: a sessão mudou
    window.location.assign("/login")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Acessos recentes</CardTitle>
        <CardDescription>Se não reconhecer algum, encerre as sessões e troque a sua senha.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {logins.length === 0 ? (
          <p className="text-sm text-muted-foreground">Os próximos acessos aparecem aqui.</p>
        ) : (
          <ul className="space-y-2">
            {logins.map((login) => (
              <li key={login.id} className="flex flex-wrap justify-between gap-x-4 text-sm">
                <span>{login.device}</span>
                <span className="tabular-nums text-muted-foreground">
                  {formatDate(login.at)}
                  {login.ip ? ` · ${login.ip}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        <ActionBar>
          <Button variant="outline" onClick={() => setConfirming(true)}>
            Sair de todos os aparelhos
          </Button>
        </ActionBar>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title="Sair de todos os aparelhos?"
          description="Todas as suas sessões, inclusive esta, precisarão entrar de novo."
          confirmLabel="Sair de todos"
          loading={busy}
          onConfirm={end}
        />
      </CardContent>
    </Card>
  )
}
