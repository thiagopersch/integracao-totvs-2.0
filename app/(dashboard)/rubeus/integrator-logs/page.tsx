"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, RefreshCw, ScrollText, X } from "lucide-react"
import { ResetOnNavigation } from "@/components/ps-docs/reset-on-navigation"
import { RubeusConnection } from "@/components/rubeus-session/rubeus-connection"
import { useRubeusHistory } from "@/components/rubeus-history/use-rubeus-history"
import { integratorLogColumns } from "@/components/rubeus-integrator/log-columns"
import { IntegratorLogDialog } from "@/components/rubeus-integrator/log-dialog"
import { EMPTY_DRAFT, IntegratorLogFilters, toFilter, type FilterDraft } from "@/components/rubeus-integrator/log-filters"
import { DataTable } from "@/components/shared/data-table"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useDestroyOnLeave } from "@/hooks/use-destroy-on-leave"
import { fetchIntegratorLogs, fetchIntegratorOptions } from "@/lib/rubeus-integrator/client"
import type { IntegratorFilter, IntegratorLogRow, IntegratorOptions } from "@/lib/rubeus-integrator/types"

const NO_OPTIONS: IntegratorOptions = { sentences: [], methods: [] }

/** What is being shown: the session it came from and the search that asked for it. A new object
 *  (even with the same values) asks Rubeus again. */
type Query = { session: string; filter?: IntegratorFilter }

function IntegratorLogsPage() {
  const history = useRubeusHistory("LOG_ANALYSIS")
  const [session, setSession] = useState("")
  const [query, setQuery] = useState<Query | null>(null)
  const [draft, setDraft] = useState<FilterDraft>(EMPTY_DRAFT)
  const [result, setResult] = useState<{ query: Query; logs: IntegratorLogRow[]; error?: string } | null>(null)
  const [options, setOptions] = useState<{ session: string; data: IntegratorOptions } | null>(null)
  const [selected, setSelected] = useState<IntegratorLogRow | null>(null)

  /** The running log search — aborted by "Cancelar busca". */
  const searchAbort = useRef<AbortController | null>(null)

  function forget() {
    setSession("")
    setQuery(null)
    setDraft(EMPTY_DRAFT)
    setResult(null)
    setOptions(null)
    setSelected(null)
  }
  useDestroyOnLeave(forget)

  /** A new session (or none) drops what the previous one loaded and fetches its latest logs. */
  function changeSession(next: string) {
    forget()
    setSession(next)
    if (next) setQuery({ session: next })
  }

  useEffect(() => {
    if (!query) return
    const controller = new AbortController()
    searchAbort.current = controller
    void fetchIntegratorLogs(query, controller.signal).then((res) => {
      if (controller.signal.aborted) return
      setResult((previous) =>
        res.success
          ? { query, logs: res.data.logs }
          : // A failed refresh keeps what the same session had already loaded.
            { query, logs: previous?.query.session === query.session ? previous.logs : [], error: res.error }
      )
    })
    return () => controller.abort()
  }, [query])

  useEffect(() => {
    if (!session) return
    const controller = new AbortController()
    void fetchIntegratorOptions({ session }, controller.signal).then((res) => {
      if (!controller.signal.aborted && res.success) setOptions({ session, data: res.data })
    })
    return () => controller.abort()
  }, [session])

  const loading = !!query && result?.query !== query
  const logs = result && result.query.session === session ? result.logs : []
  const error = loading ? undefined : result?.error

  function search(filter: IntegratorFilter | undefined) {
    if (session) setQuery({ session, filter })
  }

  /** Stops the search; what the same session had already loaded stays on screen. */
  function cancelSearch() {
    if (!query) return
    searchAbort.current?.abort()
    setResult((previous) => ({ query, logs: previous?.query.session === query.session ? previous.logs : [] }))
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <ScrollText className="h-5 w-5" /> Logs do Integrador
        </h1>
        <p className="text-sm text-muted-foreground">
          Logs da Integração TOTVS do cliente: sentença, método, data e o que foi enviado e retornado. Nada é salvo — tudo é apagado quando você sai desta página.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Acesso</CardTitle>
        </CardHeader>
        <CardContent>
          <RubeusConnection app="integrator" autoAccess history={history} cookie={session} onCookieChange={changeSession} disabled={loading} />
        </CardContent>
      </Card>

      {session && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              Log
              {!loading && <span className="text-sm font-normal text-muted-foreground">{logs.length} registro(s)</span>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <DataTable
              columns={integratorLogColumns}
              data={logs}
              loading={loading && logs.length === 0}
              refreshing={loading && logs.length > 0}
              searchPlaceholder="Buscar nos logs carregados..."
              pageSize={25}
              onRowClick={setSelected}
              toolbarActions={
                <>
                  <Button variant="outline" onClick={() => search(query?.filter)} disabled={loading}>
                    <RefreshCw className="size-4" /> Atualizar dados
                  </Button>
                  {loading && (
                    <Button variant="outline" onClick={cancelSearch}>
                      <X className="size-4" /> Cancelar busca
                    </Button>
                  )}
                </>
              }
              filterPanel={
                <IntegratorLogFilters
                  value={draft}
                  onChange={setDraft}
                  options={options?.session === session ? options.data : NO_OPTIONS}
                  disabled={loading}
                  onApply={() => search(toFilter(draft))}
                  onClear={() => {
                    setDraft(EMPTY_DRAFT)
                    if (query?.filter) search(undefined)
                  }}
                />
              }
              emptyMessage={loading ? "Buscando logs..." : "Nenhum log encontrado."}
            />
          </CardContent>
        </Card>
      )}

      <IntegratorLogDialog log={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

export default function Page() {
  return (
    <ResetOnNavigation>
      <IntegratorLogsPage />
    </ResetOnNavigation>
  )
}
