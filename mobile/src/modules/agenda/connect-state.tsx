/**
 * Shown while the person can't read their calendar (web connect-state.tsx). Connecting is Google's
 * OAuth on the web page: the in-app browser opens it and the screen reloads when it closes.
 */
import { useToast } from "@/components/toast"
import { Button, EmptyState } from "@/components/ui"
import { openWebPage } from "@/lib/web-flow"

export function ConnectState({
  configured,
  needsReauth,
  canConfigure,
  onReturn,
}: {
  configured: boolean
  needsReauth: boolean
  canConfigure: boolean
  /** Called when the browser closes, to check the connection again. */
  onReturn: () => void
}) {
  const toast = useToast()
  const open = async (path: string) => {
    try {
      await openWebPage(path)
      onReturn()
    } catch (error) {
      toast((error as Error).message, "error")
    }
  }

  if (!configured) {
    return (
      <EmptyState
        icon="settings-outline"
        title="Integração não configurada"
        message={
          canConfigure
            ? "Cadastre o cliente OAuth do Google para que cada pessoa conecte a própria agenda."
            : "Peça a um administrador para configurar a integração com o Google Agenda."
        }
        action={
          canConfigure ? (
            <Button
              title="Configurar na web"
              icon="open-outline"
              onPress={() => void open("/admin/settings?tab=agenda")}
            />
          ) : undefined
        }
      />
    )
  }
  return (
    <EmptyState
      icon="calendar-outline"
      title={needsReauth ? "Reconecte sua agenda" : "Conecte sua agenda do Google"}
      message={
        (needsReauth
          ? "O acesso ao Google expirou ou foi revogado."
          : "Você vê e edita apenas o que a sua própria conta Google permite. Os eventos não são gravados neste sistema.") +
        " A conexão é feita na página web: entre com sua conta e toque em Conectar."
      }
      action={
        <Button
          title={needsReauth ? "Reconectar" : "Conectar Google Agenda"}
          icon="logo-google"
          onPress={() => void open("/operations/agenda")}
        />
      }
    />
  )
}
