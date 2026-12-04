import Link from "next/link"
import { CalendarCog, CalendarDays } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/shared/empty-state"

/** A plain anchor on purpose: connecting is a full navigation to Google, not a client-side route. */
export function ConnectButton({ label = "Conectar Google Agenda" }: { label?: string }) {
  return (
    <Button nativeButton={false} render={<a href="/api/agenda/oauth/start" />}>
      <CalendarDays className="mr-2 h-4 w-4" /> {label}
    </Button>
  )
}

/** What to show instead of the calendar while the person can't read theirs. */
export function ConnectState({
  configured,
  needsReauth,
  canConfigure,
}: {
  configured: boolean
  needsReauth: boolean
  canConfigure: boolean
}) {
  if (!configured) {
    return (
      <div className="flex flex-col items-center">
        <EmptyState
          icon={CalendarCog}
          title="Integração não configurada"
          description={
            canConfigure
              ? "Cadastre o cliente OAuth do Google para que cada pessoa conecte a própria agenda."
              : "Peça a um administrador para configurar a integração com o Google Agenda."
          }
          className="pb-4"
        />
        {canConfigure && (
          <Button nativeButton={false} render={<Link href="/integrations/google-agenda" />}>
            Configurar
          </Button>
        )}
      </div>
    )
  }
  return (
    <div className="flex flex-col items-center">
      <EmptyState
        icon={CalendarDays}
        title={needsReauth ? "Reconecte sua agenda" : "Conecte sua agenda do Google"}
        description={
          needsReauth
            ? "O acesso ao Google expirou ou foi revogado."
            : "Você vê e edita apenas o que a sua própria conta Google permite. Os eventos não são gravados neste sistema."
        }
        className="pb-4"
      />
      <ConnectButton label={needsReauth ? "Reconectar" : undefined} />
    </div>
  )
}
