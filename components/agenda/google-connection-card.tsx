"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Unplug } from "lucide-react"
import { disconnectGoogleCalendar } from "@/actions/agenda"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/lib/toast"
import type { ConnectionStatus } from "@/services/google-calendar.service"
import { ConnectButton } from "./connect-state"

export function GoogleConnectionCard({ status }: { status: ConnectionStatus }) {
  const router = useRouter()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const linked = status.connected || status.needsReauth

  async function disconnect() {
    setBusy(true)
    const result = await disconnectGoogleCalendar()
    setBusy(false)
    setConfirm(false)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success("Agenda do Google desconectada")
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Google Agenda</CardTitle>
        <CardDescription>
          {status.connected
            ? `Conectada como ${status.email}`
            : status.needsReauth
              ? `O acesso de ${status.email} expirou: reconecte`
              : status.configured
                ? "Conecte a sua conta para ver e criar eventos na Agenda"
                : "A integração ainda não foi configurada pelo administrador"}
        </CardDescription>
      </CardHeader>
      {status.configured || linked ? (
        <CardContent className="flex flex-wrap justify-end gap-2">
          {status.configured && !status.connected && (
            <ConnectButton label={status.needsReauth ? "Reconectar" : undefined} />
          )}
          {linked && (
            <Button variant="outline" onClick={() => setConfirm(true)}>
              <Unplug className="mr-2 h-4 w-4" /> Desconectar
            </Button>
          )}
        </CardContent>
      ) : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Desconectar Google Agenda"
        description="O acesso é revogado no Google e a Agenda para de mostrar os seus eventos. Os eventos continuam na sua conta."
        confirmLabel="Desconectar"
        variant="destructive"
        loading={busy}
        onConfirm={() => void disconnect()}
      />
    </Card>
  )
}
