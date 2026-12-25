"use client"

import { listPortalsSelectiveProcesses } from "@/actions/integrations/ps-portal-docs"
import { onePortalProcesses } from "@/lib/ps-docs/process-selection"
import { CompareResultView } from "@/components/ps-compare/compare-result"
import { ProcessPicker } from "@/components/ps-compare/process-picker"
import { usePortals } from "@/components/ps-docs/portal-select"
import { MissingFieldsHint } from "@/components/ps-docs/portal-process-fields"
import { missingFieldsMessage } from "@/lib/ps-docs/portal-process"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { compareProcesses } from "@/lib/ps-compare/compare"
import type { CompareResult } from "@/lib/ps-compare/types"
import { loadProcessDoc } from "@/lib/ps-docs/client/load-process-doc"
import type { PortalProcessRef } from "@/lib/ps-docs/types"
import { toast } from "@/lib/toast"
import { AlertTriangle, GitCompare, Loader2 } from "lucide-react"
import { useRef, useState } from "react"
import { LoadPortalsButton } from "@/components/ps-docs/load-portals-button"
import { SectionTabs } from "@/components/shared/section-tabs"
import { Switch } from "@/components/ui/switch"
import { RubeusConnection } from "@/components/rubeus-session/rubeus-connection"
import { useLeaveSignal } from "@/hooks/use-destroy-on-leave"
import { NO_PORTAL_SESSION_MESSAGE } from "@/lib/rubeus-account/messages"
import { useRubeusHistory } from "@/components/rubeus-history/use-rubeus-history"
import { ResetOnNavigation } from "@/components/ps-docs/reset-on-navigation"

type SideKey = "a" | "b"
interface SideState {
  portalId: string
  processes: PortalProcessRef[] | null
  loadingProcesses: boolean
  psId: string
  progress: { done: number; total: number } | null
}
function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === "http:" || u.protocol === "https:"
  } catch {
    return false
  }
}

const emptySide = (): SideState => ({ portalId: "", processes: null, loadingProcesses: false, psId: "", progress: null })

function ComparePsPage() {
  const [cookie, setCookie] = useState("")
  const [crmDomain, setCrmDomain] = useState("")
  // Compare keeps the manual "Carregar portais": no automatic load, as before.
  const { portals, loading: loadingPortals, load: loadPortals, forget: forgetLoadedPortals, credentials, cookieReady } = usePortals({ cookie, autoLoad: false })
  const [sides, setSides] = useState<Record<SideKey, SideState>>({ a: emptySide(), b: emptySide() })
  const [comparing, setComparing] = useState(false)
  const [results, setResults] = useState<CompareResult[]>([])
  /** Compare the reference (A) with several processes of the B portal at once. */
  const [multi, setMulti] = useState(false)
  const [psIdsB, setPsIdsB] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  // Ignore process lists that arrive after the user already switched portals.
  const processRequest = useRef<Record<SideKey, number>>({ a: 0, b: 0 })
  // Cliente (obrigatório) + histórico: a comparação concluída fica salva no cliente; `?history=<id>`
  // reabre o checklist (com a exportação .xlsx) sem consultar o portal de novo.
  type CompareParams = { crmDomain: string; a: { portalId: string; psId: string }; b: { portalId: string; psId: string } }
  const history = useRubeusHistory<CompareParams, { result: CompareResult; warnings: string[] }>("COMPARE", ({ params, result: saved }) => {
    setCrmDomain(params.crmDomain ?? "")
    setResults([saved.result])
    setWarnings(saved.warnings ?? [])
  })

  const crmInvalid = !!crmDomain.trim() && !isHttpUrl(crmDomain.trim())

  const patchSide = (key: SideKey, patch: Partial<SideState>) => setSides((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }))

  const leaveSignal = useLeaveSignal()

  /** Another client: the portals and processes loaded with the previous session no longer apply. */
  function forgetPortals() {
    processRequest.current.a++
    processRequest.current.b++
    forgetLoadedPortals()
    setSides({ a: emptySide(), b: emptySide() })
    setPsIdsB([])
  }

  async function selectPortal(key: SideKey, portalId: string) {
    const request = ++processRequest.current[key]
    if (key === "b") setPsIdsB([])
    patchSide(key, { portalId, psId: "", processes: null, progress: null, loadingProcesses: !!portalId })
    if (!portalId) return
    try {
      const { processes, error } = onePortalProcesses(await listPortalsSelectiveProcesses({ credentials, idPortals: [portalId] }))
      if (request !== processRequest.current[key]) return
      if (error) {
        toast.error(error || "Erro ao listar os processos seletivos do portal")
        patchSide(key, { loadingProcesses: false, processes: [] })
        return
      }
      patchSide(key, { loadingProcesses: false, processes })
      if (processes.length === 0) toast.warning("Nenhum processo seletivo ativo encontrado no portal")
    } catch (e) {
      if (request === processRequest.current[key]) patchSide(key, { loadingProcesses: false, processes: [] })
      toast.error((e as Error).message)
    }
  }

  const targets = multi ? psIdsB : sides.b.psId ? [sides.b.psId] : []

  async function compare() {
    if (!cookieReady) return void toast.error(NO_PORTAL_SESSION_MESSAGE)
    if (!sides.a.psId || !targets.length) return void toast.error("Selecione o processo seletivo dos dois lados")
    if (crmInvalid) return void toast.error("Informe um link do CRM válido (ex: https://crm.exemplo.com.br/)")
    if (!history.requireClient()) return
    const signal = leaveSignal()

    setComparing(true)
    setError(null)
    setResults([])
    setWarnings([])
    try {
      const allWarnings: string[] = []
      const failures: string[] = []
      const portalTitle = (key: SideKey) => portals?.find((p) => String(p.id) === sides[key].portalId)?.title
      const processName = (key: SideKey, psId: string) => sides[key].processes?.find((p) => p.id === psId)?.name

      // One process after the other — server actions are serialized anyway, and it keeps the progress readable.
      const load = (key: SideKey, psId: string) => {
        patchSide(key, { progress: { done: 0, total: 0 } })
        return loadProcessDoc({
          credentials,
          idPortal: sides[key].portalId,
          idPs: psId,
          crmDomain: crmDomain.trim() || undefined,
          fallbackTitle: processName(key, psId),
          signal,
          onStart: (_doc, total) => patchSide(key, { progress: { done: 0, total } }),
          onStage: (_doc, done, total) => patchSide(key, { progress: { done, total } }),
        })
      }

      const reference = await load("a", sides.a.psId)
      if (!reference.success) {
        setError(`PS A: ${reference.error}`)
        toast.error(`PS A: ${reference.error}`)
        patchSide("a", { progress: null })
        return
      }
      const warningsA = reference.warnings.map((w) => `PS A — ${w}`)
      allWarnings.push(...warningsA)

      const done: CompareResult[] = []
      for (const psId of targets) {
        const label = multi ? `PS B (${processName("b", psId) ?? psId})` : "PS B"
        const other = await load("b", psId)
        if (!other.success) {
          failures.push(`${label}: ${other.error}`)
          patchSide("b", { progress: null })
          if (signal.aborted) break
          continue
        }
        const res = compareProcesses(reference.doc, other.doc, {
          a: { portal: portalTitle("a"), processo: processName("a", sides.a.psId) },
          b: { portal: portalTitle("b"), processo: processName("b", psId) },
        })
        const pairWarnings = [...warningsA, ...other.warnings.map((w) => `${label} — ${w}`)]
        allWarnings.push(...pairWarnings.slice(warningsA.length))
        done.push(res)
        setResults([...done])
        // One history entry per pair, so each can be reopened by itself.
        await history.save(
          `${processName("a", sides.a.psId) ?? `PS ${sides.a.psId}`} × ${processName("b", psId) ?? `PS ${psId}`}`,
          { crmDomain: crmDomain.trim(), a: { portalId: sides.a.portalId, psId: sides.a.psId }, b: { portalId: sides.b.portalId, psId } },
          { result: res, warnings: pairWarnings }
        )
      }

      setWarnings(allWarnings)
      if (failures.length) {
        setError(failures.join(" · "))
        toast.error(failures[0])
      }
      if (done.length) toast.success(done.length > 1 ? `${done.length} comparações concluídas` : "Comparação concluída")
      if (allWarnings.length > 0) toast.warning(`${allWarnings.length} aviso(s) durante a leitura da estrutura — confira o resultado.`)
    } catch (e) {
      setError((e as Error).message)
      toast.error((e as Error).message)
    } finally {
      setComparing(false)
    }
  }

  const sameProcess = !!sides.a.psId && targets.includes(sides.a.psId)

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <GitCompare className="h-5 w-5" /> Comparar processos
        </h1>
        <p className="text-sm text-muted-foreground">
          Compare dois processos seletivos (do mesmo portal ou de portais diferentes): etapas, passos, componentes, campos e feedbacks, com todas
          as propriedades de cada um. O resultado é um checklist do que está igual, diferente ou só existe de um lado.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Acesso Rubeus</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <RubeusConnection
            history={history}
            cookie={cookie}
            onCookieChange={setCookie}
            onClientSwitch={forgetPortals}
            onLinkCrm={setCrmDomain}
            disabled={comparing || loadingPortals || sides.a.loadingProcesses || sides.b.loadingProcesses}
          />
          <Field>
            <FieldLabel htmlFor="crmDomain">Link do CRM</FieldLabel>
            <Input
              id="crmDomain"
              value={crmDomain}
              onChange={(e) => setCrmDomain(e.target.value)}
              placeholder="Ex: https://crmtoledo.apprubeus.com.br/"
              aria-invalid={crmInvalid}
              disabled={comparing}
            />
            {crmInvalid ? (
              <p className="text-sm text-destructive">Informe um link válido (ex: https://crm.exemplo.com.br/)</p>
            ) : (
              <p className="text-xs text-muted-foreground">Usado para resolver o nome dos eventos Rubeus nas ações dos botões.</p>
            )}
          </Field>
          <LoadPortalsButton onClick={() => void loadPortals()} loading={loadingPortals} disabled={!cookieReady || comparing} count={portals?.length} />
        </CardContent>
      </Card>

      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <Switch
          checked={multi}
          disabled={comparing}
          onCheckedChange={(value) => {
            setMulti(value)
            // Keep what was already picked when switching modes.
            if (value) setPsIdsB(sides.b.psId ? [sides.b.psId] : [])
            else patchSide("b", { psId: psIdsB[0] ?? "" })
          }}
        />
        Comparar o PS A com vários processos de uma vez
      </label>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(["a", "b"] as const).map((key) => (
          <ProcessPicker
            key={key}
            title={key === "a" ? "PS A — referência" : multi ? "PS B — processos a ajustar" : "PS B — a ajustar"}
            description={key === "a" ? "O processo usado como modelo." : "O processo que será comparado com o modelo."}
            portals={portals}
            loadingPortals={loadingPortals}
            portalId={sides[key].portalId}
            onPortalChange={(id) => selectPortal(key, id)}
            processes={sides[key].processes}
            loadingProcesses={sides[key].loadingProcesses}
            psId={sides[key].psId}
            onPsChange={(id) => patchSide(key, { psId: id, progress: null })}
            progress={sides[key].progress}
            disabled={comparing}
            multiple={key === "b" && multi ? { values: psIdsB, onChange: setPsIdsB } : undefined}
          />
        ))}
      </div>

      <div className="flex flex-col items-center gap-2">
        <Button onClick={compare} disabled={comparing || crmInvalid || !cookieReady || !sides.a.psId || !targets.length}>
          {comparing ? <Loader2 className="size-4 animate-spin" /> : <GitCompare className="size-4" />} Comparar
        </Button>
        <MissingFieldsHint
          message={missingFieldsMessage([
            ["sessão Rubeus", cookieReady],
            ["Portal (PS A)", !!sides.a.portalId],
            ["Processo seletivo (PS A)", !!sides.a.psId],
            ["Portal (PS B)", !!sides.b.portalId],
            ["Processo seletivo (PS B)", targets.length > 0],
          ])}
        />
        {sameProcess && <span className="text-sm text-muted-foreground">O processo de referência também está entre os comparados.</span>}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <details className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <summary className="cursor-pointer font-medium">{warnings.length} aviso(s) durante a leitura da estrutura</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}

      {results.length === 1 && <CompareResultView result={results[0]} />}
      {results.length > 1 && (
        <SectionTabs
          sections={results.map((item, index) => ({
            value: `${index}-${item.b.idPs}`,
            label: item.b.processo || `PS ${item.b.idPs}`,
            content: <CompareResultView result={item} />,
          }))}
        />
      )}
    </div>
  )
}

export default function Page() {
  return (
    <ResetOnNavigation>
      <ComparePsPage />
    </ResetOnNavigation>
  )
}
