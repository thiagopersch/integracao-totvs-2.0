"use client"

import { fetchStageDocumentation, listSelectiveProcessStages } from "@/actions/integrations/ps-docs"
import { fetchPortalOverview, listPortalsSelectiveProcesses } from "@/actions/integrations/ps-portal-docs"
import { LogicTrailResult } from "@/components/ps-docs/logic-trail-result"
import { PortalProcessesCard, portalRunSettled, settledProcessDocs } from "@/components/ps-docs/portal-processes-card"
import { useFormPortals } from "@/components/ps-docs/portal-select"
import { PortalMultiField, PortalProcessMultiFields, portalTitleOf, useMultiProcesses } from "@/components/ps-docs/portal-process-multi-fields"
import { LoadPortalsButton } from "@/components/ps-docs/load-portals-button"
import { MissingFieldsHint } from "@/components/ps-docs/portal-process-fields"
import { parseProcessKeys, pickedProcessRefs, processRefKey, selectionFromParams } from "@/lib/ps-docs/process-selection"
import { overviewsOf, runTitle } from "@/lib/rubeus-history/ps-docs-run"
import { missingFieldsMessage } from "@/lib/ps-docs/portal-process"
import { RubeusConnection } from "@/components/rubeus-session/rubeus-connection"
import { useFormCookie } from "@/components/rubeus-session/use-form-cookie"
import { useRubeusHistory } from "@/components/rubeus-history/use-rubeus-history"
import type { PsDocsHistoryParams, PsDocsHistoryResult } from "@/lib/rubeus-history/types"
import { StylePanel } from "@/components/ps-docs/style-panel"
import { CollapsibleCardHeader } from "@/components/shared/collapsible-card-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { extractLogicTrails, extractPortalLogicTrails } from "@/lib/ps-docs/logic-trail"
import { parseCookieString, type PsCredentials } from "@/lib/ps-docs/credential"
import {
  DEFAULT_DOC_OPTIONS,
  DEFAULT_STYLE,
  type DocumentacaoPS,
  type PortalOverviewSpec,
  type PortalProcessDocState,
  type PortalProcessRef,
  type StyleConfig,
} from "@/lib/ps-docs/types"
import { psDocsSchema, type PsDocsFormInput } from "@/schemas/ps-docs.schema"
import { zodResolver } from "@hookform/resolvers/zod"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import { GitBranch, Globe, Info, Loader2, Sparkles, Workflow } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { useForm, useWatch, type Resolver } from "react-hook-form"
import { toast } from "@/lib/toast"
import { useDestroyOnLeave, useLeaveSignal } from "@/hooks/use-destroy-on-leave"
import { LEFT_PAGE_MESSAGE } from "@/lib/rubeus-account/messages"
import { ResetOnNavigation } from "@/components/ps-docs/reset-on-navigation"

type DocMode = "processo" | "portal"
type EscopoPortal = "portal" | "tudo"

function PsLogicDocsPage() {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isValid },
  } = useForm<PsDocsFormInput>({
    mode: "onChange",
    resolver: zodResolver(psDocsSchema) as Resolver<PsDocsFormInput>,
    defaultValues: {
      docMode: "processo",
      cookie: "",
      processos: [],
      crmDomain: "",
      idPortals: [],
      localId: "2",
    },
  })
  const docMode = useWatch({ control, name: "docMode" }) as DocMode
  const processosValue = useWatch({ control, name: "processos" })
  const idPortalsValue = useWatch({ control, name: "idPortals" })
  const crmDomainValue = useWatch({ control, name: "crmDomain" })
  const selectProcesses = (keys: string[]) => setValue("processos", keys, { shouldValidate: true, shouldDirty: true })
  const [style, setStyle] = useState<StyleConfig>(DEFAULT_STYLE)
  const [escopoPortal, setEscopoPortal] = useState<EscopoPortal>("tudo")
  const [formOpen, setFormOpen] = useState(true)
  const [processesOpen, setProcessesOpen] = useState(true)

  // Modo "processo seletivo específico".
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [model, setModel] = useState<DocumentacaoPS | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const logicDoc = useMemo(() => (model ? extractLogicTrails(model) : null), [model])

  // Modo "portal inteiro".
  const [portalSubmitting, setPortalSubmitting] = useState(false)
  const [portalOverviewLoading, setPortalOverviewLoading] = useState(false)
  const [portalOverviews, setPortalOverviews] = useState<PortalOverviewSpec[]>([])
  // Which mode the list of processes below belongs to: a run with several (or no) processes picked
  // lists them too, not only "Portal inteiro".
  const [listMode, setListMode] = useState<DocMode>("portal")
  const [processDocs, setProcessDocs] = useState<PortalProcessDocState[]>([])

  // Cliente (obrigatório) + histórico — ver "Gerar documentação".
  const history = useRubeusHistory<PsDocsHistoryParams, PsDocsHistoryResult>("LOGIC_DOCS", ({ params, result }) => {
    setValue("docMode", params.docMode)
    const selection = selectionFromParams(params)
    setValue("processos", selection.processos)
    setValue("idPortals", selection.idPortals)
    setValue("localId", params.localId || "2")
    setValue("crmDomain", params.crmDomain ?? "")
    setStyle(result.style)
    if (result.mode === "processo") {
      setModel(result.model)
      setWarnings(result.warnings)
    } else {
      setPortalOverviews(overviewsOf(result))
      setProcessDocs(result.processDocs)
      setListMode(params.docMode)
    }
    setFormOpen(false)
  })
  const pendingPortalSave = useRef<{ title: string; params: PsDocsHistoryParams; overviews: PortalOverviewSpec[] } | null>(null)
  useEffect(() => {
    const pending = pendingPortalSave.current
    if (!pending || !portalRunSettled(processDocs)) return
    pendingPortalSave.current = null
    void history.save(pending.title, pending.params, {
      mode: "portal",
      overviews: pending.overviews,
      processDocs: settledProcessDocs(processDocs),
      style,
      options: DEFAULT_DOC_OPTIONS,
    })
  }, [processDocs, history, style])
  const historyParams = (d: PsDocsFormInput): PsDocsHistoryParams => ({
    docMode: d.docMode as PsDocsHistoryParams["docMode"],
    processos: d.processos,
    idPortals: d.idPortals,
    localId: d.localId,
    crmDomain: d.crmDomain,
  })
  const portalLogicDocs = useMemo(
    () =>
      portalOverviews.map((overview) => ({
        model: { tituloPortal: overview.geral.nome, idPs: overview.idPortal, trilhas: extractPortalLogicTrails(overview) },
        warnings: overview.warnings ?? [],
      })),
    [portalOverviews]
  )

  function updateProcessDoc(
    key: string,
    patch: Partial<PortalProcessDocState> | ((prev: PortalProcessDocState) => Partial<PortalProcessDocState>)
  ) {
    setProcessDocs((prev) =>
      prev.map((p) => (processRefKey(p.ref) === key ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p))
    )
  }

  const [cookie, setCookie] = useFormCookie(setValue)
  const portalPicker = useFormPortals(cookie, getValues, setValue)
  const processList = useMultiProcesses({ credentials: portalPicker.credentials, cookieReady: portalPicker.cookieReady, idPortals: idPortalsValue })
  const leaveSignal = useLeaveSignal()
  // An interrupted portal run is not saved as if it had finished.
  useDestroyOnLeave(() => {
    pendingPortalSave.current = null
  })
  /** Portal processes still being generated — the client can't change meanwhile. */
  const generating = processDocs.length > 0 && !portalRunSettled(processDocs)

  const toCredentials = (d: PsDocsFormInput): PsCredentials => parseCookieString(d.cookie)

  function reloadPortals() {
    processList.reload()
    void portalPicker.load()
  }

  async function handleSubmitProcesso(data: PsDocsFormInput, idPortal: string, idPs: string) {
    const credentials = toCredentials(data)
    const crmDomain = data.crmDomain
    const signal = leaveSignal()

    setLoading(true)
    setError(null)
    setWarnings([])
    setModel(null)
    setProgress(null)
    // A list left by a previous multi run in this mode would sit under the new single result.
    if (listMode === "processo") {
      setPortalOverviews([])
      setProcessDocs([])
    }

    try {
      const listRes = await listSelectiveProcessStages({ credentials, idPortal, idPs, crmDomain: crmDomain.trim() || undefined })
      if (!listRes.success || !listRes.stages || !listRes.fieldCatalogEntries) {
        setError(listRes.error || "Erro ao consultar o processo seletivo")
        toast.error(listRes.error || "Erro ao consultar o processo seletivo")
        return
      }

      let built: DocumentacaoPS = {
        tituloPortal: listRes.tituloPortal ?? `Processo Seletivo ${idPs}`,
        idPs: listRes.idPs ?? idPs,
        etapas: [],
      }
      setModel(built)
      setProgress({ done: 0, total: listRes.stages.length })

      const allWarnings: string[] = [...(listRes.catalogWarnings ?? [])]
      for (const stage of listRes.stages) {
        if (signal.aborted) {
          setError(LEFT_PAGE_MESSAGE)
          return
        }
        const stageRes = await fetchStageDocumentation({
          credentials,
          idPortal,
          idPs,
          stage: stage.ref,
          fieldCatalogEntries: listRes.fieldCatalogEntries,
          actionCatalogEntries: listRes.actionCatalogEntries,
        })
        if (stageRes.success && stageRes.etapa) {
          built = { ...built, etapas: [...built.etapas, stageRes.etapa] }
          setModel(built)
          if (stageRes.warnings) allWarnings.push(...stageRes.warnings)
        } else {
          allWarnings.push(`Etapa "${stage.label}": ${stageRes.error ?? "falha ao consultar"}`)
        }
        setProgress((prev) => (prev ? { ...prev, done: prev.done + 1 } : prev))
      }

      setWarnings(allWarnings)
      setFormOpen(false)
      toast.success("Trilhas de lógica geradas com sucesso")
      void history.save(`Processo ${idPs} — ${built.tituloPortal}`, historyParams(data), {
        mode: "processo",
        model: built,
        warnings: allWarnings,
        style,
        options: DEFAULT_DOC_OPTIONS,
      })
      if (allWarnings.length > 0)
        toast.warning(`${allWarnings.length} aviso(s) durante a leitura da estrutura — confira o resultado.`)
    } finally {
      setLoading(false)
    }
  }

  /** Gera as trilhas de UM processo seletivo — chamada em paralelo para todos os processos da
   *  execução, cada uma atualizando só a própria entrada de `processDocs` conforme
   *  progride, para que o usuário não precise esperar todas terminarem para ver as primeiras. */
  async function generateOneProcessDoc(ref: PortalProcessRef, credentials: PsCredentials, crmDomain: string, signal: AbortSignal) {
    const key = processRefKey(ref)
    const idPortal = ref.portal!.id
    if (signal.aborted) return void updateProcessDoc(key, { status: "error", error: LEFT_PAGE_MESSAGE })
    updateProcessDoc(key, { status: "loading" })
    try {
      const listRes = await listSelectiveProcessStages({
        credentials,
        idPortal,
        idPs: ref.id,
        crmDomain: crmDomain.trim() || undefined,
      })
      if (!listRes.success || !listRes.stages || !listRes.fieldCatalogEntries) {
        updateProcessDoc(key, { status: "error", error: listRes.error || "Erro ao consultar o processo seletivo" })
        return
      }

      let doc: DocumentacaoPS = {
        tituloPortal: listRes.tituloPortal ?? ref.name,
        idPs: listRes.idPs ?? ref.id,
        etapas: [],
      }
      updateProcessDoc(key, { doc, progress: { done: 0, total: listRes.stages.length } })

      const allWarnings: string[] = [...(listRes.catalogWarnings ?? [])]
      for (const stage of listRes.stages) {
        if (signal.aborted) return void updateProcessDoc(key, { status: "error", error: LEFT_PAGE_MESSAGE })
        const stageRes = await fetchStageDocumentation({
          credentials,
          idPortal,
          idPs: ref.id,
          stage: stage.ref,
          fieldCatalogEntries: listRes.fieldCatalogEntries,
          actionCatalogEntries: listRes.actionCatalogEntries,
        })
        if (stageRes.success && stageRes.etapa) {
          doc = { ...doc, etapas: [...doc.etapas, stageRes.etapa] }
          if (stageRes.warnings) allWarnings.push(...stageRes.warnings)
        } else {
          allWarnings.push(`Etapa "${stage.label}": ${stageRes.error ?? "falha ao consultar"}`)
        }
        updateProcessDoc(key, (prev) => ({
          doc,
          progress: prev.progress ? { done: prev.progress.done + 1, total: prev.progress.total } : undefined,
        }))
      }

      updateProcessDoc(key, { status: "done", doc, warnings: allWarnings })
    } catch (e) {
      updateProcessDoc(key, { status: "error", error: (e as Error).message })
    }
  }

  /** Lists the processes and starts one generation for each, without waiting here. */
  function runProcessList(data: PsDocsFormInput, refs: PortalProcessRef[], overviews: PortalOverviewSpec[], signal: AbortSignal) {
    const credentials = toCredentials(data)
    pendingPortalSave.current = signal.aborted ? null : { title: runTitle(data.idPortals, overviews, refs.length), params: historyParams(data), overviews }
    setProcessDocs(refs.map((ref) => ({ ref, status: "pending", warnings: [] })))
    setProcessesOpen(true)
    setFormOpen(false)
    toast.success(`Gerando as trilhas de lógica de ${refs.length} processo(s) seletivo(s)...`)
    for (const ref of refs) void generateOneProcessDoc(ref, credentials, data.crmDomain, signal)
  }

  /** Several processes picked: only they are documented, without the portal configuration. */
  function handleSubmitSelected(data: PsDocsFormInput) {
    setModel(null)
    setError(null)
    setPortalOverviews([])
    setListMode("processo")
    const refs = pickedProcessRefs(data.processos, processList.byPortal, (id) => portalTitleOf(portalPicker.portals, id))
    runProcessList(data, refs, [], leaveSignal())
  }

  /** Portal configuration of every picked portal and, unless `scope` is "portal", all their active
   *  processes. Also the path of "Processo seletivo" with no process picked. */
  async function handleSubmitPortal(data: PsDocsFormInput, scope: typeof escopoPortal) {
    const credentials = toCredentials(data)
    const { idPortals, localId } = data
    const signal = leaveSignal()

    setPortalSubmitting(true)
    setPortalOverviewLoading(true)
    setPortalOverviews([])
    setProcessDocs([])
    setListMode(data.docMode as DocMode)
    if (data.docMode === "processo") {
      setModel(null)
      setError(null)
    }

    try {
      const loadOverviews = Promise.all(
        idPortals.map(async (idPortal) => {
          const res = await fetchPortalOverview({ credentials, idPortal, localId })
          if (res.success && res.overview) return res.overview
          toast.error(`Portal ${idPortal}: ${res.error || "erro ao consultar os dados gerais do portal"}`)
          return null
        })
      ).then((list) => list.filter((o) => o !== null))

      if (scope === "portal") {
        const overviews = await loadOverviews
        if (overviews.length === 0) return
        setPortalOverviews(overviews)
        setFormOpen(false)
        toast.success("Trilhas de lógica do portal geradas com sucesso")
        void history.save(runTitle(idPortals, overviews), historyParams(data), {
          mode: "portal",
          overviews,
          processDocs: [],
          style,
          options: DEFAULT_DOC_OPTIONS,
        })
        return
      }

      const [overviews, listRes] = await Promise.all([loadOverviews, listPortalsSelectiveProcesses({ credentials, idPortals })])
      setPortalOverviews(overviews)
      setPortalOverviewLoading(false)

      if (!listRes.success) {
        toast.error(listRes.error || "Erro ao listar os processos seletivos do portal")
        return
      }
      const refs = listRes.results.flatMap((result) => {
        if (result.error) toast.error(`Portal ${result.idPortal}: ${result.error}`)
        const title = overviews.find((o) => String(o.idPortal) === result.idPortal)?.geral.nome || portalTitleOf(portalPicker.portals, result.idPortal)
        return result.processes.map((p) => ({ id: p.id, identifier: p.identifier ?? p.id, name: p.name, portal: { id: result.idPortal, title } }))
      })
      if (refs.length === 0) {
        toast.warning("Nenhum processo seletivo ativo encontrado")
        return
      }
      runProcessList(data, refs, overviews, signal)
    } finally {
      setPortalSubmitting(false)
      setPortalOverviewLoading(false)
    }
  }

  function submit(data: PsDocsFormInput) {
    if (data.docMode === "portal") return handleSubmitPortal(data, escopoPortal)
    const picked = parseProcessKeys(data.processos)
    if (picked.length === 0) return handleSubmitPortal(data, "tudo")
    if (picked.length === 1) return handleSubmitProcesso(data, picked[0].idPortal, picked[0].idPs)
    return handleSubmitSelected(data)
  }

  const missing = missingFieldsMessage([
    ["sessão Rubeus", !!cookie.trim()],
    ["Portal", idPortalsValue.length > 0],
    ["Link do CRM", !!crmDomainValue?.trim()],
  ])

  const showList = listMode === docMode
  const listActive = showList && (portalSubmitting || portalOverviewLoading || portalOverviews.length > 0 || processDocs.length > 0)
  /** One run at a time: a new one would replace the list still being filled. */
  const busy = loading || portalSubmitting || generating

  const showStylePanel = listActive || (docMode === "processo" && (loading || !!model || !!error))

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <GitBranch className="h-5 w-5" /> Trilhas de lógica
        </h1>
        <p className="text-sm text-muted-foreground">
          Lê a mesma estrutura de processos seletivos ou de portais inteiros usada em &quot;Gerar documentação&quot;, mas
          mostra apenas as trilhas de lógica: onde cada regra de exibição/ocultação/execução está configurada, suas
          condições, e de onde vem o valor de cada campo (consulta SQL TOTVS ou fonte externa) — início, meio e fim de
          cada caminho.
        </p>
      </div>

      <Card>
        <CollapsibleCardHeader
          title="Parâmetros das trilhas"
          open={formOpen}
          onToggle={() => setFormOpen((open) => !open)}
          controlsId="ps-logic-docs-form"
          expandLabel="Expandir parâmetros"
          collapseLabel="Recolher parâmetros"
          summary={[
            `${docMode === "portal" ? "Portal inteiro" : "Processos seletivos"} · ${idPortalsValue.join(", ") || "—"}`,
            docMode === "processo" ? (processosValue.length ? `${processosValue.length} processo(s)` : "todos os processos") : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        <CardContent id="ps-logic-docs-form" hidden={!formOpen}>
          <form
            onSubmit={(e) => {
              if (!history.requireClient()) {
                e.preventDefault()
                return
              }
              void handleSubmit(submit)(e)
            }}
            className="space-y-4"
            noValidate
          >
            <RubeusConnection
              history={history}
              cookie={cookie}
              onCookieChange={setCookie}
              onClientSwitch={portalPicker.forgetClient}
              onLinkCrm={(link) => setValue("crmDomain", link, { shouldValidate: true })}
              disabled={loading || portalSubmitting || generating}
            />
            <Field>
              <FieldLabel>
                Deseja as trilhas de lógica de processos seletivos ou do portal inteiro?
              </FieldLabel>
              <ToggleButtonGroup
                exclusive
                color="primary"
                value={docMode}
                onChange={(_e, v: DocMode | null) => v && setValue("docMode", v, { shouldValidate: true })}
                aria-label="Tipo de documentação"
                sx={{ flexWrap: "wrap", "& .MuiToggleButton-root": { gap: 1, px: 2, textTransform: "none" } }}
              >
                <ToggleButton value="processo">
                  <Workflow className="h-4 w-4" /> Processos seletivos
                </ToggleButton>
                <ToggleButton value="portal">
                  <Globe className="h-4 w-4" /> Portal inteiro
                </ToggleButton>
              </ToggleButtonGroup>
            </Field>

            {docMode === "portal" && (
              <Field>
                <FieldLabel>Escopo</FieldLabel>
                <ToggleButtonGroup
                  exclusive
                  color="primary"
                  value={escopoPortal}
                  onChange={(_e, v: EscopoPortal | null) => v && setEscopoPortal(v)}
                  aria-label="Escopo das trilhas do portal"
                  sx={{ flexWrap: "wrap", "& .MuiToggleButton-root": { gap: 1, px: 2, textTransform: "none" } }}
                >
                  <ToggleButton value="tudo">Portal e processos seletivos</ToggleButton>
                  <ToggleButton value="portal">Apenas o portal</ToggleButton>
                </ToggleButtonGroup>
              </Field>
            )}

            <div className="space-y-4">
              {docMode === "processo" ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <PortalProcessMultiFields
                    portals={portalPicker.portals}
                    loadingPortals={portalPicker.loading}
                    processes={processList}
                    idPortals={idPortalsValue}
                    processos={processosValue}
                    onPortalsChange={portalPicker.select}
                    onProcessosChange={selectProcesses}
                    portalError={errors.idPortals?.message}
                    disabled={busy}
                  >
                    <LoadPortalsButton onClick={reloadPortals} loading={portalPicker.loading} disabled={!portalPicker.cookieReady || busy} count={portalPicker.portals?.length} />
                  </PortalProcessMultiFields>
                  <Field>
                    <FieldLabel htmlFor="crmDomain">Link do CRM *</FieldLabel>
                    <Input
                      id="crmDomain"
                      {...register("crmDomain")}
                      placeholder="Ex: https://crmtoledo.apprubeus.com.br/"
                      aria-invalid={!!errors.crmDomain}
                    />
                    <FieldError errors={[errors.crmDomain]} />
                  </Field>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <PortalMultiField
                    portals={portalPicker.portals}
                    loading={portalPicker.loading}
                    value={idPortalsValue}
                    onChange={portalPicker.select}
                    error={errors.idPortals?.message}
                    disabled={busy}
                  >
                    <LoadPortalsButton onClick={reloadPortals} loading={portalPicker.loading} disabled={!portalPicker.cookieReady || busy} count={portalPicker.portals?.length} />
                  </PortalMultiField>
                  <Field>
                    <FieldLabel htmlFor="crmDomainPortal">Link do CRM *</FieldLabel>
                    <Input
                      id="crmDomainPortal"
                      {...register("crmDomain")}
                      placeholder="Ex: https://crmtoledo.apprubeus.com.br/"
                      aria-invalid={!!errors.crmDomain}
                    />
                    <FieldError errors={[errors.crmDomain]} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="localId" className="flex items-center gap-1.5">
                      Local ID
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button type="button" className="inline-flex" aria-label="Ajuda sobre o Local ID">
                              <Info className="h-3.5 w-3.5 text-muted-foreground" />
                            </button>
                          }
                        />
                        <TooltipContent>Necessário para a listagem das consultas do portal.</TooltipContent>
                      </Tooltip>
                    </FieldLabel>
                    <Input
                      id="localId"
                      inputMode="numeric"
                      {...register("localId")}
                      placeholder="2"
                      aria-invalid={!!errors.localId}
                    />
                    <FieldError errors={[errors.localId]} />
                  </Field>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center gap-2">
              <Button
                type="submit"
                size="lg"
                disabled={!isValid || busy}
                sx={{ px: 4, borderRadius: 6 }}
              >
                {loading || portalSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-2" />
                )}
                Gerar trilhas de lógica
              </Button>
              <MissingFieldsHint message={missing} />
              {docMode === "processo" && loading && progress && (
                <div className="w-full max-w-xs space-y-1">
                  <Progress value={(progress.done / Math.max(progress.total, 1)) * 100} />
                  <p className="text-xs text-muted-foreground text-center">
                    {progress.done}/{progress.total} etapa(s) processada(s)
                  </p>
                </div>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {showStylePanel && <StylePanel style={style} onChange={setStyle} />}

      {docMode === "processo" && logicDoc && <LogicTrailResult model={logicDoc} warnings={warnings} style={style} />}

      {docMode === "processo" && error && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Erro</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {showList && portalOverviewLoading && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Consultando dados gerais do portal...</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-1/2" />
          </CardContent>
        </Card>
      )}

      {showList &&
        !portalOverviewLoading &&
        portalLogicDocs.map(({ model: overviewTrails, warnings: overviewWarnings }) => (
          <LogicTrailResult key={overviewTrails.idPs} model={overviewTrails} warnings={overviewWarnings} style={style} />
        ))}

      {showList && (
        <PortalProcessesCard
          processDocs={processDocs}
          open={processesOpen}
          onToggle={() => setProcessesOpen((open) => !open)}
          controlsId="ps-logic-docs-processes"
          errorFallback="Falha ao gerar as trilhas deste processo."
          renderDoc={(doc, p) => <LogicTrailResult model={extractLogicTrails(doc)} warnings={p.warnings} style={style} />}
        />
      )}
    </div>
  )
}

export default function Page() {
  return (
    <ResetOnNavigation>
      <PsLogicDocsPage />
    </ResetOnNavigation>
  )
}
