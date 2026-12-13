/** Buscar elementos (web rubeus/field-search). */
import { Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { apiStream } from "@/api/stream"
import { PickerField } from "@/components/picker"
import { Banner, Button, Card, Muted, Screen, SegmentedControl, SwitchRow, TextField } from "@/components/ui"
import { RubeusConnection } from "@/modules/rubeus/connection"
import { HitList, type ComponentDetail } from "@/modules/rubeus/hits"
import { saveGeneration } from "@/modules/rubeus/history"
import {
  cookieMark,
  cookieReady,
  parseProcessKey,
  processKey,
  usePortalProcesses,
  usePortals,
} from "@/modules/rubeus/portal"
import { searchScope, type Hit, type ScopeEvent } from "@/modules/rubeus/search"
import { TotvsAudit } from "@/modules/rubeus/totvs-audit"

type Mode = "processo" | "portal" | "ambiente"
type Scope = {
  key: string
  events: ScopeEvent[]
  portal: string
  fieldCatalogEntries: unknown
  actionCatalogEntries?: unknown
}

export default function FieldSearchScreen() {
  const [clientId, setClientId] = useState("")
  const [cookie, setCookie] = useState("")
  const [kind, setKind] = useState<"elementos" | "totvs">("elementos")
  const [mode, setMode] = useState<Mode>("processo")
  const [idPortals, setPortals] = useState<string[]>([])
  const [processos, setProcessos] = useState<string[]>([])
  const [localId, setLocalId] = useState("2")
  const [crmDomain, setCrmDomain] = useState("")
  const [term, setTerm] = useState("")
  const [exact, setExact] = useState(false)
  const [phase, setPhase] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [result, setResult] = useState<{ id: number; hits: Hit[]; term: string } | null>(null)
  // The structure read from Rubeus, only in memory: a new term searches it without asking again.
  const scope = useRef<Scope | null>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const portals = usePortals(cookie)
  const portalList = portals.data?.portals ?? []
  const selected = idPortals.length === 0 && portalList.length === 1 ? [String(portalList[0].id)] : idPortals
  const processes = usePortalProcesses(cookie, mode === "processo" && kind === "elementos" ? selected : [])
  const portalTitle = (id: string) => portalList.find((p) => String(p.id) === id)?.title ?? `Portal ${id}`

  const needsPortal = mode !== "ambiente"
  const crmOk = /^https?:\/\/.+/i.test(crmDomain.trim())
  const missing = [
    !cookieReady(cookie) && "sessão Rubeus",
    needsPortal && selected.length === 0 && "Portal",
    needsPortal && !crmOk && "Link do CRM",
    !term.trim() && "o que buscar",
  ].filter(Boolean)

  const scopeKey = JSON.stringify([
    mode,
    cookieMark(cookie),
    crmDomain.trim(),
    mode === "processo" ? [selected, processos] : mode === "portal" ? [selected, localId] : null,
  ])

  const read = async (signal: AbortSignal): Promise<Scope | null> => {
    const next: Scope = { key: scopeKey, events: [], portal: "—", fieldCatalogEntries: [] }
    const found: string[] = []
    let finished = false
    let failure = ""
    await apiStream<ScopeEvent>(
      "/stream/ps-field-search",
      {
        docMode: mode,
        cookie,
        idPortals: selected,
        processos: mode === "processo" ? processos : [],
        crmDomain: crmDomain.trim(),
        localId,
      },
      (event) => {
        if (event.type === "progress") setPhase(`${event.label} (${event.done}/${event.total})`)
        else if (event.type === "warning") found.push(...(event.messages as string[]))
        else if (event.type === "error") failure = String(event.error)
        else if (event.type === "done") {
          finished = true
          next.portal = String(event.portal)
          next.fieldCatalogEntries = event.fieldCatalogEntries
          next.actionCatalogEntries = event.actionCatalogEntries
        } else next.events.push(event)
      },
      signal
    )
    setWarnings(found)
    if (failure || !finished) {
      setError(failure || "A leitura foi interrompida.")
      return null
    }
    return next
  }

  const search = async (force = false) => {
    const current = new AbortController()
    controller.current = current
    setError(null)
    setResult(null)
    setPhase("Iniciando a leitura")
    try {
      let loaded = scope.current
      if (force || !loaded || loaded.key !== scopeKey) {
        setWarnings([])
        loaded = await read(current.signal)
        scope.current = loaded
      }
      if (!loaded) return
      setPhase("Procurando")
      const hits = await searchScope(loaded.events, term.trim(), exact, loaded.portal)
      setResult({ id: Date.now(), hits, term: term.trim() })
      const where =
        mode === "ambiente"
          ? "ambiente"
          : mode === "processo" && processos.length
            ? `${processos.length} processo(s)`
            : `${selected.length} portal(is)`
      void saveGeneration({
        clientId,
        tool: "FIELD_SEARCH",
        title: `"${term.trim()}" — ${where} (${hits.length} ocorrência${hits.length === 1 ? "" : "s"})`,
        params: { docMode: mode, termo: term.trim(), exact, idPortals: selected, processos, localId, crmDomain },
        result: { hits, warnings },
      }).catch((e) => setError(`Não foi salvo no histórico: ${errorMessage(e)}`))
    } catch (e) {
      if (!current.signal.aborted) setError(errorMessage(e))
    } finally {
      setPhase(null)
    }
  }

  const busy = phase !== null

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Buscar elementos" }} />
      <RubeusConnection
        clientId={clientId}
        onClient={(id, client) => {
          setClientId(id)
          setResult(null)
          if (client?.linkCrm) setCrmDomain(client.linkCrm)
        }}
        cookie={cookie}
        onCookie={(next) => {
          if (next === cookie) return
          setCookie(next)
          setPortals([])
          setProcessos([])
          scope.current = null
          setResult(null)
        }}
        disabled={busy}
      />
      <SegmentedControl
        options={[
          { value: "elementos", label: "Elementos" },
          { value: "totvs", label: "Integração TOTVS" },
        ]}
        value={kind}
        onChange={setKind}
      />
      {kind === "totvs" ? (
        <TotvsAudit key={cookieMark(cookie)} cookie={cookie} />
      ) : (
        <>
          <Card>
            <SegmentedControl
              options={[
                { value: "processo", label: "Processos" },
                { value: "portal", label: "Portal" },
                { value: "ambiente", label: "Ambiente" },
              ]}
              value={mode}
              onChange={setMode}
            />
            {needsPortal ? (
              <PickerField
                label="Portal"
                required
                multiple
                disabled={busy}
                placeholder={!cookieReady(cookie) ? "Conecte o cliente para carregar" : portals.isFetching ? "Carregando…" : "Selecione o portal"}
                options={portalList.map((p) => ({ id: String(p.id), name: `${p.title} (${p.id})` }))}
                value={selected}
                onChange={(ids) => {
                  setPortals(ids)
                  setProcessos((c) => c.filter((key) => ids.includes(parseProcessKey(key).idPortal)))
                }}
              />
            ) : (
              <Muted>Todos os portais, processos ativos, páginas e pop-ups que a sessão enxerga.</Muted>
            )}
            {portals.isError ? <Banner tone="error" message={errorMessage(portals.error)} /> : null}
            {mode === "processo" ? (
              <PickerField
                label="Processos seletivos"
                multiple
                clearable
                disabled={busy || !selected.length}
                placeholder={processes.isFetching ? "Carregando…" : "Todos"}
                options={(processes.data?.results ?? []).flatMap((r) =>
                  r.processes.map((p) => ({ id: processKey(r.idPortal, p.id), name: `${p.name} (${p.id})`, subtitle: portalTitle(r.idPortal) }))
                )}
                value={processos}
                onChange={setProcessos}
              />
            ) : null}
            {mode === "portal" ? (
              <TextField label="Local ID" value={localId} onChangeText={setLocalId} keyboardType="number-pad" editable={!busy} />
            ) : null}
            <TextField
              label="Link do CRM"
              required={needsPortal}
              value={crmDomain}
              onChangeText={setCrmDomain}
              placeholder="https://crm.exemplo.com.br/"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              editable={!busy}
            />
          </Card>
          <Card>
            <TextField
              label="O que buscar"
              required
              value={term}
              onChangeText={setTerm}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Nome, rótulo, ID do campo, valor…"
            />
            <SwitchRow label="Termo exato" value={exact} onChange={setExact} />
          </Card>
          {missing.length ? <Muted>Falta: {missing.join(", ")}.</Muted> : null}
          <Button title="Buscar" icon="search-outline" loading={busy} disabled={busy || missing.length > 0 || !clientId} onPress={() => void search()} />
          {result && !busy ? (
            <Button title="Ler a estrutura de novo" variant="ghost" compact onPress={() => void search(true)} />
          ) : null}
          {phase ? <Muted>{phase}. Mantenha o app aberto.</Muted> : null}
          {error ? <Banner tone="error" message={error} /> : null}
          {warnings.length ? <Banner tone="warning" message={warnings.join("\n")} /> : null}
          {result ? (
            <HitList
              key={result.id}
              hits={result.hits}
              term={result.term}
              loadDetail={async (componentId) => {
                const res = await rpcWithTimeout<{ detail: ComponentDetail }>(90_000, "rubeus.search.detail", cookie, {
                  componentId,
                  fieldCatalogEntries: scope.current?.fieldCatalogEntries,
                  actionCatalogEntries: scope.current?.actionCatalogEntries,
                })
                return res.detail
              }}
            />
          ) : null}
        </>
      )}
    </Screen>
  )
}
