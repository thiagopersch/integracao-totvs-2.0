"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { PasswordInput } from "@/components/ui/password-input"
import { ShareUnavailable } from "@/components/share/share-unavailable"

type Phase = "loading" | "pin" | "unavailable" | "locked" | "rate-limited"

/** The token lives in the URL fragment (`/s#<token>`): browsers never send it, so it stays out of
 *  server logs, proxies, analytics and Referer. It is read once, stripped from the address bar and
 *  posted to /api/share/session, which answers with the session cookie. */
export function ShareEntry() {
  const [phase, setPhase] = useState<Phase>("loading")
  const [pin, setPin] = useState("")
  const [pinError, setPinError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const tokenRef = useRef<string | null>(null)
  const started = useRef(false)

  async function exchange(pinValue?: string) {
    const token = tokenRef.current
    if (!token) return setPhase("unavailable")
    setSubmitting(true)
    try {
      const response = await fetch("/api/share/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, pin: pinValue || undefined }),
        cache: "no-store",
      })
      const body = (await response.json().catch(() => null)) as { ok?: boolean; code?: string; redirect?: string } | null
      if (body?.ok && body.redirect) {
        // Full navigation: the cookie was just set and the server components must read it.
        tokenRef.current = null
        window.location.replace(body.redirect)
        return
      }
      switch (body?.code) {
        case "PIN_REQUIRED":
          setPhase("pin")
          break
        case "PIN_INVALID":
          setPhase("pin")
          setPinError("Código de acesso incorreto.")
          break
        case "PIN_LOCKED":
          setPhase("locked")
          break
        case "RATE_LIMITED":
          setPhase("rate-limited")
          break
        default:
          setPhase("unavailable")
      }
    } catch {
      setPhase("unavailable")
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    // Strict Mode runs effects twice in dev; the first run already stripped the fragment.
    if (started.current) return
    started.current = true
    const hash = window.location.hash.replace(/^#/, "")
    window.history.replaceState(null, "", window.location.pathname)
    tokenRef.current = hash || null
    void exchange()
  }, [])

  if (phase === "unavailable") return <ShareUnavailable />
  if (phase === "locked")
    return <ShareUnavailable description="Muitas tentativas com o código de acesso. Aguarde alguns minutos e abra o link novamente." />
  if (phase === "rate-limited")
    return <ShareUnavailable description="Muitas tentativas em pouco tempo. Aguarde um minuto e abra o link novamente." />

  return (
    <div className="flex min-h-[70vh] items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto w-fit rounded-full bg-primary/10 p-3">
            <ShieldCheck className="h-8 w-8 text-primary" />
          </div>
          <CardTitle className="text-xl font-bold">Acesso compartilhado</CardTitle>
          <CardDescription>
            {phase === "pin" ? "Digite o código de acesso que você recebeu junto com o link." : "Validando o link…"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {phase === "pin" ? (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                setPinError(null)
                void exchange(pin)
              }}
            >
              <Field>
                <FieldLabel htmlFor="share-pin">Código de acesso</FieldLabel>
                <PasswordInput
                  id="share-pin"
                  value={pin}
                  onChange={setPin}
                  autoComplete="off"
                  aria-invalid={!!pinError}
                />
                {pinError && <FieldError errors={[{ message: pinError }]} />}
              </Field>
              <Button type="submit" className="w-full" disabled={submitting || pin.length === 0}>
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Acessar
              </Button>
            </form>
          ) : (
            <div className="flex justify-center py-4">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
