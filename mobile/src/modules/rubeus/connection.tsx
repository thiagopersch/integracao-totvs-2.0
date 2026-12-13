/**
 * Rubeus access of a tool screen (components/rubeus-session of the web): sign in to the Rubeus
 * account (typed or saved), pick a client and "Acessar" to get its portal cookie, or paste the
 * cookie. E-mail, password, account session and cookies live only in this component's memory:
 * nothing is stored on the device and everything is gone when the screen closes.
 */
import { useState } from "react"
import { View } from "react-native"

import { api, errorMessage } from "@/api/client"
import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { Banner, Button, Card, Muted, SectionTitle, TextField } from "@/components/ui"
import { spacing } from "@/theme/theme"

export type RubeusClient = { id: string; name: string; color: string; linkCrm: string | null }
type Access = { clientId: string; blocked: boolean }
type Login = { account: { name?: string; email?: string }; ticket: string; clients: Access[] }

const post = <T,>(path: string, body: unknown) =>
  api<T>(`/stream/rubeus-session${path}`, { method: "POST", body, timeoutMs: 90_000 })

export function useRubeusClients(enabled = true) {
  return useRpc<RubeusClient[]>("rubeus.clients", [], { enabled, staleTime: 60_000 })
}

export function RubeusConnection({
  clientId,
  onClient,
  cookie,
  onCookie,
  disabled,
}: {
  clientId: string
  onClient: (id: string, client?: RubeusClient) => void
  cookie: string
  onCookie: (cookie: string) => void
  disabled?: boolean
}) {
  const { can } = useSession()
  const canUseSaved = can("rubeus_credentials", "use")
  const clients = useRubeusClients()
  const saved = useRpc<{ id: string; name: string; email: string }[]>("rubeus.savedAccounts", [], {
    enabled: canUseSaved,
  })
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [savedId, setSavedId] = useState("")
  const [session, setSession] = useState<Login | null>(null)
  // Cookies obtained on this visit, per client — switching back doesn't ask Rubeus again.
  const [cookies, setCookies] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<"login" | "access" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState(false)

  const allowed = new Map(session?.clients.map((c) => [c.clientId, c]))
  const access = allowed.get(clientId)
  const connected = !!clientId && !!cookie && cookies[clientId] === cookie
  const account = savedId || saved.data?.[0]?.id || ""
  const options = (clients.data ?? []).filter((c) => manual || !session || allowed.has(c.id) || c.id === clientId)

  const run = async (kind: "login" | "access", task: () => Promise<void>) => {
    setBusy(kind)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(errorMessage(e))
      // An expired account session asks for the password again.
      if ((e as { code?: string }).code === "expired") setSession(null)
    } finally {
      setBusy(null)
    }
  }

  const enter = (path: string, body: unknown) =>
    run("login", async () => {
      const data = await post<Login>(path, body)
      setSession(data)
      setEmail("")
      setManual(false)
    }).finally(() => setPassword(""))

  const open = () =>
    run("access", async () => {
      if (!session) return
      const data = await post<{ cookie: string; ticket: string }>("/access", { ticket: session.ticket, clientId })
      setSession({ ...session, ticket: data.ticket })
      setCookies((c) => ({ ...c, [clientId]: data.cookie }))
      onCookie(data.cookie)
    })

  const choose = (id: string) => {
    onClient(id, clients.data?.find((c) => c.id === id))
    // A cookie belongs to one client: it never follows the user to another one.
    if (id !== clientId) onCookie(cookies[id] ?? "")
  }

  const leave = () => {
    setSession(null)
    setCookies({})
    setError(null)
    onCookie("")
  }

  return (
    <Card>
      <SectionTitle>Acesso Rubeus</SectionTitle>
      {session ? (
        <>
          <Muted>Conectado como {session.account.name || session.account.email || "usuário Rubeus"}.</Muted>
          <Button title="Sair da conta Rubeus" variant="ghost" compact onPress={leave} disabled={!!busy || disabled} />
        </>
      ) : (
        <>
          {saved.data?.length ? (
            <View style={{ gap: spacing.sm }}>
              <PickerField
                label="Conta salva"
                options={saved.data.map((a) => ({ id: a.id, name: `${a.name} — ${a.email}` }))}
                value={account ? [account] : []}
                onChange={(ids) => setSavedId(ids[0] ?? "")}
              />
              <Button
                title="Entrar com conta salva"
                variant="secondary"
                loading={busy === "login"}
                disabled={!!busy || disabled}
                onPress={() => void enter("/saved", { credentialId: account })}
              />
            </View>
          ) : null}
          <Muted>O e-mail e a senha servem só para este acesso: nada é salvo no aparelho.</Muted>
          <TextField
            label="E-mail da Rubeus"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
          />
          <TextField
            label="Senha da Rubeus"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="off"
            textContentType="oneTimeCode"
          />
          <Button
            title="Entrar na Rubeus"
            loading={busy === "login"}
            disabled={!!busy || disabled || !email.trim() || !password}
            onPress={() => void enter("", { email: email.trim(), password })}
          />
        </>
      )}
      {error ? <Banner tone="error" message={error} /> : null}
      {clients.isError ? <Banner tone="error" message="A lista de clientes não respondeu." /> : null}

      <PickerField
        label="Cliente"
        required
        options={options.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
        value={clientId ? [clientId] : []}
        onChange={(ids) => choose(ids[0] ?? "")}
        disabled={disabled || !!busy}
      />
      {session && !manual ? (
        <>
          <Button
            title={connected ? "Acessar novamente" : "Acessar"}
            icon="log-in-outline"
            variant={connected ? "secondary" : "primary"}
            loading={busy === "access"}
            disabled={!!busy || disabled || !access || access.blocked}
            onPress={() => void open()}
          />
          <Muted>
            {!clientId
              ? "Selecione o cliente e toque em Acessar."
              : !access
                ? "A sua conta Rubeus não tem acesso ao CRM cadastrado neste cliente."
                : access.blocked
                  ? "A Rubeus está com o acesso a este ambiente desabilitado."
                  : connected
                    ? "Conectado a Inscrições e matrículas deste cliente."
                    : "Toque em Acessar para abrir Inscrições e matrículas deste cliente."}
          </Muted>
        </>
      ) : null}

      <Button
        title={manual ? "Ocultar cookie manual" : "Colar cookie manualmente"}
        variant="ghost"
        compact
        disabled={!!busy || disabled}
        onPress={() => {
          if (manual) onCookie(cookies[clientId] ?? "")
          setManual(!manual)
        }}
      />
      {manual ? (
        <TextField
          label="Cookie do portal admin"
          value={cookie}
          onChangeText={onCookie}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          style={{ maxHeight: 120 }}
          hint="Em admin.portal.apprbs.com.br, copie o cabeçalho Cookie de uma requisição (client_id, inscricoes_session e XSRF-TOKEN)."
        />
      ) : null}
    </Card>
  )
}
