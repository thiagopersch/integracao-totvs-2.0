"use client"

import { fetchStageDocumentation, listSelectiveProcessStages } from "@/actions/integrations/ps-docs"
import { fetchPortalOverview, listPortalSelectiveProcesses } from "@/actions/integrations/ps-portal-docs"
import { LogicTrailResult } from "@/components/ps-docs/logic-trail-result"
import { PortalProcessesCard, portalRunSettled, settledProcessDocs } from "@/components/ps-docs/portal-processes-card"
import { PortalSelect, useFormPortals } from "@/components/ps-docs/portal-select"
import { LoadPortalsButton } from "@/components/ps-docs/load-portals-button"
import { MissingFieldsHint, PortalProcessFields } from "@/components/ps-docs/portal-process-fields"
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
      idPs: "",
      crmDomain: "",
      idPortal: "",
      localId: "2",
    },
  })
  const docMode = useWatch({ control, name: "docMode" }) as DocMode
  const idPsValue = useWatch({ control, name: "idPs" })
  const idPortalValue = useWatch({ control, name: "idPortal" })
  const crmDomainValue = useWatch({ control, name: "crmDomain" })
  const selectProcess = (id: string) => setValue("idPs", id, { shouldValidate: true, shouldDirty: true })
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
  const [portalOverview, setPortalOverview] = useState<PortalOverviewSpec | null>(null)
  const [processDocs, setProcessDocs] = useState<PortalProcessDocState[]>([])

  // Cliente (obrigatório) + histórico — ver "Gerar documentação".
  const history = useRubeusHistory<PsDocsHistoryParams, PsDocsHistoryResult>("LOGIC_DOCS", ({ params, result }) => {
    setValue("docMode", params.docMode)
    setValue("idPs", params.idPs ?? "")
    setValue("idPortal", params.idPortal ?? "")
    setValue("localId", params.localId || "2")
    setValue("crmDomain", params.crmDomain ?? "")
    setStyle(result.style)
    if (result.mode === "processo") {
      setModel(result.model)
      setWarnings(result.warnings)
    } else {
      setPortalOverview(result.overview)
      setProcessDocs(result.processDocs)
    }
    setFormOpen(false)
  })
  const pendingPortalSave = useRef<{ params: PsDocsHistoryParams; overview: PortalOverviewSpec | null } | null>(null)
  useEffect(() => {
    const pending = pendingPortalSave.current
    if (!pending || !portalRunSettled(processDocs)) return
    pendingPortalSave.current = null
    void history.save(`Portal ${pending.params.idPortal}${pending.overview?.geral.nome ? ` — ${pending.overview.geral.nome}` : ""}`, pending.params, {
      mode: "portal",
      overview: pending.overview,
      processDocs: settledProcessDocs(processDocs),
      style,
      options: DEFAULT_DOC_OPTIONS,
    })
  }, [processDocs, history, style])
  const historyParams = (d: PsDocsFormInput): PsDocsHistoryParams => ({
    docMode: d.docMode as PsDocsHistoryParams["docMode"],
    idPs: d.idPs,
    idPortal: d.idPortal,
    localId: d.localId,
    crmDomain: d.crmDomain,
  })
  const portalLogicDoc = useMemo(
    () =>
      portalOverview
        ? { tituloPortal: portalOverview.geral.nome, idPs: portalOverview.idPortal, trilhas: extractPortalLogicTrails(portalOverview) }
        : null,
    [portalOverview]
  )

  function updateProcessDoc(
    id: string,
    patch: Partial<PortalProcessDocState> | ((prev: PortalProcessDocState) => Partial<PortalProcessDocState>)
  ) {
    setProcessDocs((prev) =>
      prev.map((p) => (p.ref.id === id ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p))
    )
  }

  const [cookie, setCookie] = useFormCookie(setValue)
  const portalPicker = useFormPortals(cookie, getValues, setValue)
  const leaveSignal = useLeaveSignal()
  // An interrupted portal run is not saved as if it had finished.
  useDestroyOnLeave(() => {
    pendingPortalSave.current = null
  })
  /** Portal processes still being generated — the client can't change meanwhile. */
  const generating = processDocs.length > 0 && !portalRunSettled(processDocs)

  const toCredentials = (d: PsDocsFormInput): PsCredentials => parseCookieString(d.cookie)

  async function handleSubmitProcesso(data: PsDocsFormInput) {
    const credentials = toCredentials(data)
    const idPs = data.idPs
    const crmDomain = data.crmDomain
    const signal = leaveSignal()

    setLoading(true)
    setError(null)
    setWarnings([])
    setModel(null)
    setProgress(null)

    try {
      const listRes = await listSelectiveProcessStages({ credentials, idPortal: data.idPortal, idPs, crmDomain: crmDomain.trim() || undefined })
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
          idPortal: data.idPortal,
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

  /** Gera as trilhas de UM processo seletivo do portal — chamada em paralelo para todos os
   *  processos ativos, cada uma atualizando só a própria entrada de `processDocs` conforme
   *  progride, para que o usuário não precise esperar todas terminarem para ver as primeiras. */
  async function generateOneProcessDoc(ref: PortalProcessRef, credentials: PsCredentials, idPortal: string, crmDomain: string, signal: AbortSignal) {
    if (signal.aborted) return void updateProcessDoc(ref.id, { status: "error", error: LEFT_PAGE_MESSAGE })
    updateProcessDoc(ref.id, { status: "loading" })
    try {
      const listRes = await listSelectiveProcessStages({
        credentials,
        idPortal,
        idPs: ref.id,
        crmDomain: crmDomain.trim() || undefined,
      })
      if (!listRes.success || !listRes.stages || !listRes.fieldCatalogEntries) {
        updateProcessDoc(ref.id, { status: "error", error: listRes.error || "Erro ao consultar o processo seletivo" })
        return
      }

      let doc: DocumentacaoPS = {
        tituloPortal: listRes.tituloPortal ?? ref.name,
        idPs: listRes.idPs ?? ref.id,
        etapas: [],
      }
      updateProcessDoc(ref.id, { doc, progress: { done: 0, total: listRes.stages.length } })

      const allWarnings: string[] = [...(listRes.catalogWarnings ?? [])]
      for (const stage of listRes.stages) {
        if (signal.aborted) return void updateProcessDoc(ref.id, { status: "error", error: LEFT_PAGE_MESSAGE })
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
        updateProcessDoc(ref.id, (prev) => ({
          doc,
          progress: prev.progress ? { done: prev.progress.done + 1, total: prev.progress.total } : undefined,
        }))
      }

      updateProcessDoc(ref.id, { status: "done", doc, warnings: allWarnings })
    } catch (e) {
      updateProcessDoc(ref.id, { status: "error", error: (e as Error).message })
    }
  }

  async function handleSubmitPortal(data: PsDocsFormInput) {
    const credentials = toCredentials(data)
    const { idPortal, localId, crmDomain } = data
    const signal = leaveSignal()

    setPortalSubmitting(true)
    setPortalOverviewLoading(true)
    setPortalOverview(null)
    setProcessDocs([])

    try {
      if (escopoPortal === "portal") {
        const overviewRes = await fetchPortalOverview({ credentials, idPortal, localId })
        setPortalOverviewLoading(false)
        if (overviewRes.success && overviewRes.overview) {
          setPortalOverview(overviewRes.overview)
          setFormOpen(false)
          toast.success("Trilhas de lógica do portal geradas com sucesso")
          void history.save(`Portal ${idPortal} — ${overviewRes.overview.geral.nome || "configuração"}`, historyParams(data), {
            mode: "portal",
            overview: overviewRes.overview,
            processDocs: [],
            style,
            options: DEFAULT_DOC_OPTIONS,
          })
        } else toast.error(overviewRes.error || "Erro ao consultar os dados gerais do portal")
        return
      }

      const [overviewRes, listRes] = await Promise.all([
        fetchPortalOverview({ credentials, idPortal, localId }),
        listPortalSelectiveProcesses({ credentials, idPortal }),
      ])

      if (overviewRes.success && overviewRes.overview) setPortalOverview(overviewRes.overview)
      else toast.error(overviewRes.error || "Erro ao consultar os dados gerais do portal")
      setPortalOverviewLoading(false)

      if (!listRes.success || !listRes.processes) {
        toast.error(listRes.error || "Erro ao listar os processos seletivos do portal")
        return
      }
      if (listRes.processes.length === 0) {
        toast.warning("Nenhum processo seletivo ativo encontrado no portal")
        return
      }

      const initial: PortalProcessDocState[] = listRes.processes.map((ref) => ({
        ref,
        status: "pending",
        warnings: [],
      }))
      pendingPortalSave.current = signal.aborted ? null : { params: historyParams(data), overview: overviewRes.success ? (overviewRes.overview ?? null) : null }
      setProcessDocs(initial)
      setProcessesOpen(true)
      setFormOpen(false)
      toast.success(`Gerando as trilhas de lógica de ${initial.length} processo(s) seletivo(s)...`)

      for (const ref of listRes.processes) void generateOneProcessDoc(ref, credentials, idPortal, crmDomain, signal)
    } finally {
      setPortalSubmitting(false)
    }
  }

  const missing = missingFieldsMessage([
    ["sessão Rubeus", !!cookie.trim()],
    ["Portal", !!idPortalValue],
    ...(docMode === "processo" ? ([["Processo seletivo", !!idPsValue]] as [string, boolean][]) : []),
    ["Link do CRM", !!crmDomainValue?.trim()],
  ])

  const showStylePanel =
    docMode === "processo"
      ? loading || !!model || !!error
      : portalSubmitting || portalOverviewLoading || !!portalOverview || processDocs.length > 0

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <GitBranch className="h-5 w-5" /> Trilhas de lógica
        </h1>
        <p className="text-sm text-muted-foreground">
          Lê a mesma estrutura de um processo seletivo ou de um portal inteiro usada em &quot;Gerar documentação&quot;, mas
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
            docMode === "portal" ? `Portal inteiro · ${idPortalValue || "—"}` : `Processo seletivo · ${idPsValue || "—"}`,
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
              void handleSubmit((d) => (d.docMode === "processo" ? handleSubmitProcesso(d) : handleSubmitPortal(d)))(e)
            }}
            className="space-y-4"
            noValidate
          >
            <RubeusConnection
              history={history}
              cookie={cookie}
              onCookieChange={setCookie}
              onClientSwitch={() => {
                portalPicker.forgetClient()
                selectProcess("")
              }}
              onLinkCrm={(link) => setValue("crmDomain", link, { shouldValidate: true })}
              disabled={loading || portalSubmitting || generating}
            />
            <Field>
              <FieldLabel>
                Deseja as trilhas de lógica de um processo seletivo específico ou do portal inteiro?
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
                  <Workflow className="h-4 w-4" /> Processo seletivo específico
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
                  <PortalProcessFields
                    picker={portalPicker}
                    idPortal={idPortalValue}
                    idPs={idPsValue}
                    onPortalChange={portalPicker.select}
                    onProcessChange={selectProcess}
                    portalError={errors.idPortal?.message}
                    processError={errors.idPs?.message}
                    disabled={loading}
                  />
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
                  <Field>
                    <FieldLabel htmlFor="idPortal">Portal *</FieldLabel>
                    <PortalSelect
                      id="idPortal"
                      portals={portalPicker.portals}
                      loading={portalPicker.loading}
                      value={idPortalValue}
                      onChange={portalPicker.select}
                      invalid={!!errors.idPortal}
                    />
                    <LoadPortalsButton onClick={() => void portalPicker.load()} loading={portalPicker.loading} disabled={!portalPicker.cookieReady} count={portalPicker.portals?.length} />
                    <FieldError errors={[errors.idPortal]} />
                  </Field>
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
                disabled={!isValid || (docMode === "processo" ? loading : portalSubmitting)}
                sx={{ px: 4, borderRadius: 6 }}
              >
                {(docMode === "processo" ? loading : portalSubmitting) ? (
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

      {docMode === "portal" && portalOverviewLoading && (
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

      {docMode === "portal" && !portalOverviewLoading && portalLogicDoc && (
        <LogicTrailResult model={portalLogicDoc} warnings={portalOverview?.warnings ?? []} style={style} />
      )}

      {docMode === "portal" && (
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
