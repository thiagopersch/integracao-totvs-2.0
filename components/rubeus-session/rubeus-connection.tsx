"use client"

import { CheckCircle2, KeyRound, Loader2, LogIn, LogOut, PlugZap } from "lucide-react"
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react"
import { listUsableRubeusCredentials } from "@/actions/admin/rubeus-credentials"
import { CredentialsFields } from "@/components/ps-docs/credentials-fields"
import { RubeusClientField } from "@/components/rubeus-history/rubeus-client-field"
import { LoadError } from "@/components/shared/load-error"
import type { RubeusHistoryField } from "@/components/rubeus-history/use-rubeus-history"
import { crmLinks, NO_CRM_LINK } from "@/lib/rubeus-crm/link"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useDestroyOnLeave } from "@/hooks/use-destroy-on-leave"
import { useHasPermission } from "@/hooks/use-permissions"
import { rubeusAccess, rubeusLogin, rubeusLoginSaved } from "@/lib/rubeus-account/client"
import type { RubeusLoginResponse } from "@/lib/rubeus-account/types"
import { toast } from "@/lib/toast"

const MANUAL_LOGIN = "manual"

interface RubeusConnectionProps {
  history: RubeusHistoryField
  /** Portal admin cookie the tool runs with — owned by the page. */
  cookie: string
  onCookieChange: (cookie: string) => void
  /** The user moved from one client to another: drop what was loaded with the previous session. */
  onClientSwitch?: () => void
  onLinkCrm?: (linkCrm: string) => void
  disabled?: boolean
  /** Picking a client the account can reach, with no cookie yet, runs "Acessar" by itself. */
  autoAccess?: boolean
  /** Which app "Acessar" opens. For the integrator, `cookie` is its encrypted session and there is
   *  no manual cookie. */
  app?: "enrollment" | "integrator"
}

/**
 * Rubeus access of a tool page: sign in to the Rubeus account, pick one of the clients it can
 * access and "Acessar" to open its "Inscrições e matrículas" session. Pasting the cookie by hand
 * stays available (accounts with two-factor authentication).
 *
 * E-mail, password, account session and cookies live only in this component's memory: nothing is
 * stored, and all of it is destroyed when the user leaves the page.
 */
export function RubeusConnection({ history, cookie, onCookieChange, onClientSwitch, onLinkCrm, disabled, autoAccess, app = "enrollment" }: RubeusConnectionProps) {
  const appName = app === "integrator" ? "Integração TOTVS" : "Inscrições e matrículas"
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [session, setSession] = useState<RubeusLoginResponse | null>(null)
  /** Cookies obtained on this visit, per client and CRM — switching back doesn't ask Rubeus again. */
  const [cookies, setCookies] = useState<Record<string, string>>({})
  const [signingIn, setSigningIn] = useState(false)
  const [accessing, setAccessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  // Accounts the team saved (name + e-mail only — the password never reaches the browser).
  const canUseSaved = useHasPermission("rubeus_credentials", "use")
  /** `null` while the saved accounts are loading. */
  const [loadedAccounts, setSavedAccounts] = useState<{ id: string; name: string; email: string }[] | null>(null)
  const [chosenId, setSavedId] = useState("")
  const [savedFailed, setSavedFailed] = useState(false)
  const [savedAttempt, setSavedAttempt] = useState(0)
  const loadingAccounts = canUseSaved && !loadedAccounts && !savedFailed
  const savedAccounts = loadedAccounts ?? []
  // With a single saved account it comes selected; with more than one, the person picks.
  const savedId = chosenId || (savedAccounts.length === 1 ? savedAccounts[0].id : "")
  const typing = !loadingAccounts && (savedAccounts.length === 0 || savedId === MANUAL_LOGIN)
  // Bumped on leave/sign-out, so a request still in flight can't bring the data back.
  const generation = useRef(0)

  const { clientId, clients, crmId, link } = history
  // A cookie belongs to one CRM of one client.
  const target = clientId ? `${clientId}|${link ?? ""}` : ""
  const allowed = new Map(session?.clients.map((c) => [c.clientId, c]))

  function destroy() {
    generation.current++
    setEmail("")
    setPassword("")
    setSession(null)
    setCookies({})
    setSigningIn(false)
    setAccessing(false)
    setError(null)
    setManual(false)
    onCookieChange("")
  }
  useDestroyOnLeave(destroy)

  useEffect(() => {
    if (!canUseSaved) return
    let cancelled = false
    listUsableRubeusCredentials()
      .then((accounts) => {
        if (cancelled) return
        setSavedFailed(false)
        setSavedAccounts(accounts)
      })
      .catch(() => !cancelled && setSavedFailed(true))
    return () => {
      cancelled = true
    }
  }, [canUseSaved, savedAttempt])

  // A cookie belongs to one client: it never follows the user to another one.
  const previousTarget = useRef(target)
  const syncClient = useEffectEvent((next: string) => {
    const previous = previousTarget.current
    if (previous === next) return
    previousTarget.current = next
    // The same client only getting its link (list just loaded, branch just picked) is not a switch.
    if (previous && previous !== `${clientId}|`) {
      onCookieChange(cookies[next] ?? "")
      onClientSwitch?.()
    } else if (cookies[next]) onCookieChange(cookies[next])
    // No cookie for this CRM yet: open its session now instead of waiting for the "Acessar" click.
    if (autoAccess && link && !cookies[next] && session && !manual) {
      const found = allowed.get(clientId)
      if (found && !found.blocked) void access()
    }
  })
  useEffect(() => {
    syncClient(target)
  }, [target])

  async function signIn() {
    if (signingIn) return
    if (!email.trim() || !password) {
      setError("Informe o e-mail e a senha da Rubeus")
      return
    }
    const current = generation.current
    setSigningIn(true)
    setError(null)
    const res = await rubeusLogin({ email: email.trim(), password })
    if (current !== generation.current) return
    setPassword("")
    setSigningIn(false)
    if (!res.success) {
      setError(res.error)
      return
    }
    setEmail("")
    setSession(res.data)
    setManual(false)
  }

  async function signInSaved() {
    if (signingIn || !savedId || savedId === MANUAL_LOGIN) return
    const current = generation.current
    setSigningIn(true)
    setError(null)
    const res = await rubeusLoginSaved({ credentialId: savedId })
    if (current !== generation.current) return
    setSigningIn(false)
    if (!res.success) {
      setError(res.error)
      return
    }
    setSession(res.data)
    setManual(false)
  }

  async function access() {
    if (!session || !clientId) return
    const key = target
    const current = generation.current
    setAccessing(true)
    setError(null)
    const res = await rubeusAccess({ ticket: session.ticket, clientId, crmId: crmId || undefined, app })
    if (current !== generation.current) return
    setAccessing(false)
    if (!res.success) {
      if (res.code === "expired") setSession(null)
      setError(res.error)
      toast.error(res.error)
      return
    }
    setSession((s) => s && { ...s, ticket: res.data.ticket })
    setCookies((c) => ({ ...c, [key]: res.data.cookie }))
    // The selects are disabled while accessing, so `key` is still the selected one.
    onCookieChange(res.data.cookie)
    toast.success(`Conectado a ${appName}`)
  }

  const accountItems = [
    ...savedAccounts.map((a) => ({ value: a.id, label: `${a.name} — ${a.email}` })),
    { value: MANUAL_LOGIN, label: "(Login manual)" },
  ]

  const submitOnEnter = (event: KeyboardEvent) => {
    // These fields may sit inside the tool's own <form>: Enter signs in instead of submitting it.
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    void signIn()
  }

  // The selected client stays listed (e.g. reopened from the history) even outside the Rubeus list.
  const options = manual || !session ? clients : (clients?.filter((c) => allowed.has(c.id) || c.id === clientId || !crmLinks(c).length) ?? null)
  const selectedAccess = allowed.get(clientId)
  const connected = !!clientId && !!cookie && cookies[target] === cookie
  const busy = !!disabled || signingIn || accessing

  const status = !clientId
    ? "Selecione o cliente e clique em Acessar."
    : !link
      ? history.client?.branches.length
        ? "Selecione a filial e o CRM."
        : `${NO_CRM_LINK}.`
    : !selectedAccess
      ? "A sua conta Rubeus não tem acesso ao CRM cadastrado neste cliente."
      : selectedAccess.blocked
        ? "A Rubeus está com o acesso a este ambiente desabilitado."
        : connected
          ? `Conectado a ${appName} deste cliente.`
          : `Clique em Acessar para abrir ${appName} deste cliente.`

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-md border p-4">
        {session ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium">Conectado à Rubeus como {session.account.name}</p>
              <p className="truncate text-xs text-muted-foreground">{session.account.email}</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={destroy} disabled={busy}>
              <LogOut className="size-4" /> Sair da Rubeus
            </Button>
          </div>
        ) : (
          <>
            {loadingAccounts && <Skeleton className="h-9 w-full md:w-96" />}
            {savedAccounts.length > 0 && (
              <div className="space-y-2">
                <div>
                  <p className="text-sm font-medium">Usar conta salva</p>
                  <p className="text-xs text-muted-foreground">A senha fica criptografada no servidor: você não precisa digitá-la.</p>
                </div>
                <div className="flex flex-col gap-2 md:flex-row md:items-center">
                  <Select
                    items={accountItems}
                    value={savedId}
                    onValueChange={(id) => {
                      if (!id) return
                      setSavedId(id)
                      setError(null)
                      // Leaving the manual login drops what was typed.
                      setEmail("")
                      setPassword("")
                    }}
                    disabled={signingIn || !!disabled}
                  >
                    <SelectTrigger className="w-full md:w-96" aria-label="Usar conta salva">
                      <SelectValue placeholder="Selecione a conta" />
                    </SelectTrigger>
                    <SelectContent>
                      {accountItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {savedId !== MANUAL_LOGIN && (
                    <Button type="button" onClick={() => void signInSaved()} disabled={signingIn || !!disabled || !savedId} className="w-full md:w-auto">
                      {signingIn ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
                      Entrar com conta salva
                    </Button>
                  )}
                </div>
              </div>
            )}
            {typing && (
              <>
                <div>
                  <p className="text-sm font-medium">{savedAccounts.length ? "Login manual" : "Entrar na Rubeus"}</p>
                  <p className="text-xs text-muted-foreground">
                    O e-mail e a senha servem só para este acesso: nada é salvo e tudo é apagado quando você sai desta página.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2" onKeyDown={submitOnEnter}>
                  <Field>
                    <FieldLabel htmlFor="rubeusEmail">E-mail da Rubeus</FieldLabel>
                    <Input
                      id="rubeusEmail"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={signingIn}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="rubeusPassword">Senha da Rubeus</FieldLabel>
                    <PasswordInput id="rubeusPassword" value={password} onChange={setPassword} autoComplete="new-password" disabled={signingIn} />
                  </Field>
                </div>
                <Button type="button" onClick={() => void signIn()} disabled={signingIn || !!disabled} className="w-full md:w-auto">
                  {signingIn ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
                  Entrar na Rubeus
                </Button>
              </>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      {(savedFailed || history.clientsFailed) && (
        <LoadError
          message={
            history.clientsFailed
              ? "A lista de clientes não respondeu."
              : "As contas Rubeus salvas não responderam."
          }
          onRetry={() => {
            if (history.clientsFailed) history.reloadClients()
            setSavedFailed(false)
            setSavedAttempt((n) => n + 1)
          }}
        />
      )}

      <div className="space-y-2">
        <RubeusClientField
          history={{ ...history, clients: signingIn ? null : options }}
          onLinkCrm={onLinkCrm}
          disabled={busy || (!session && !manual)}
          hint={app === "integrator" ? "Aparecem os clientes que a sua conta Rubeus acessa." : undefined}
        />
        {!session && !manual && <p className="text-xs text-muted-foreground">Entre na Rubeus para escolher o cliente.</p>}
        {session && !manual && options?.length === 0 && (
          <p className="text-sm text-destructive">
            Nenhum cliente do app corresponde aos ambientes da sua conta Rubeus. Confira o Link do CRM no cadastro do cliente.
          </p>
        )}
        {session &&
          (accessing ? (
            <Skeleton className="h-9 w-full md:w-96" />
          ) : (
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <Button
                type="button"
                variant={connected ? "outline" : "default"}
                onClick={() => void access()}
                disabled={busy || !link || !selectedAccess || selectedAccess.blocked}
                className="w-full md:w-auto"
              >
                <PlugZap className="size-4" /> {cookies[target] ? "Reconectar" : "Acessar"}
              </Button>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                {connected && <CheckCircle2 className="size-4 text-green-600 dark:text-green-500" />}
                {status}
              </p>
            </div>
          ))}
      </div>

      {app === "enrollment" && (
        <div className="space-y-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={manual}
            disabled={busy}
            onClick={() => {
              // Leaving the manual mode drops what was pasted.
              if (manual) onCookieChange(cookies[target] ?? "")
              setManual(!manual)
            }}
          >
            {manual ? "Ocultar cookie manual" : "Colar cookie manualmente"}
          </Button>
          {manual && <CredentialsFields value={cookie} onChange={onCookieChange} />}
        </div>
      )}
    </div>
  )
}
