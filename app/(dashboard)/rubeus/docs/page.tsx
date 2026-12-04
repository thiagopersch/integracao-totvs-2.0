"use client"

import { fetchPortalOverview, listPortalSelectiveProcesses } from "@/actions/integrations/ps-portal-docs"
import { DocOptionsPanel, docOptionsSummary } from "@/components/ps-docs/doc-options-panel"
import { PortalOverviewPreview } from "@/components/ps-docs/portal-overview-preview"
import { ProcessDocResult } from "@/components/ps-docs/process-doc-result"
import { PortalProcessesCard, PortalProcessesExport, portalRunSettled, settledProcessDocs } from "@/components/ps-docs/portal-processes-card"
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
import { loadProcessDoc } from "@/lib/ps-docs/client/load-process-doc"
import { parseCookieString, type PsCredentials } from "@/lib/ps-docs/credential"
import {
  DEFAULT_DOC_OPTIONS,
  DEFAULT_STYLE,
  type DocOptions,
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
import { FileText, Globe, Info, Loader2, Sparkles, Workflow } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useForm, useWatch, type Resolver } from "react-hook-form"
import { toast } from "@/lib/toast"
import { useDestroyOnLeave, useLeaveSignal } from "@/hooks/use-destroy-on-leave"
import { ResetOnNavigation } from "@/components/ps-docs/reset-on-navigation"

type DocMode = "processo" | "portal"

function PsDocsPage() {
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
  const [cookie, setCookie] = useFormCookie(setValue)
  const portalPicker = useFormPortals(cookie, getValues, setValue)
  const leaveSignal = useLeaveSignal()
  const [style, setStyle] = useState<StyleConfig>(DEFAULT_STYLE)
  // "Conteúdo da documentação": the detail flags only affect rendering (preview + exports), so they
  // apply instantly even after generating; `escopoPortal` is read when the portal is submitted.
  const [docOptions, setDocOptions] = useState<DocOptions>(DEFAULT_DOC_OPTIONS)
  // The parameters form starts open and collapses once the documentation renders, so the result
  // gets the room; the user can reopen it from the header.
  const [formOpen, setFormOpen] = useState(true)
  const [processesOpen, setProcessesOpen] = useState(true)

  // Modo "processo seletivo específico" — inalterado em relação ao comportamento anterior.
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [model, setModel] = useState<DocumentacaoPS | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  // Modo "portal inteiro".
  const [portalSubmitting, setPortalSubmitting] = useState(false)
  const [portalOverviewLoading, setPortalOverviewLoading] = useState(false)
  const [portalOverview, setPortalOverview] = useState<PortalOverviewSpec | null>(null)
  const [processDocs, setProcessDocs] = useState<PortalProcessDocState[]>([])

  // Cliente (obrigatório) + histórico: a geração concluída fica salva no cliente e `?history=<id>`
  // reabre uma geração salva.
  const history = useRubeusHistory<PsDocsHistoryParams, PsDocsHistoryResult>("DOCS", ({ params, result }) => {
    setValue("docMode", params.docMode)
    setValue("idPs", params.idPs ?? "")
    setValue("idPortal", params.idPortal ?? "")
    setValue("localId", params.localId || "2")
    setValue("crmDomain", params.crmDomain ?? "")
    setStyle(result.style)
    setDocOptions(result.options)
    if (result.mode === "processo") {
      setModel(result.model)
      setWarnings(result.warnings)
    } else {
      setPortalOverview(result.overview)
      setProcessDocs(result.processDocs)
    }
    setFormOpen(false)
  })
  // Portal runs finish asynchronously (one request per process); saved once every process settles.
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
      options: docOptions,
    })
  }, [processDocs, history, style, docOptions])

  // An interrupted portal run is not saved as if it had finished.
  useDestroyOnLeave(() => {
    pendingPortalSave.current = null
  })
  /** Portal processes still being generated — the client can't change meanwhile. */
  const generating = processDocs.length > 0 && !portalRunSettled(processDocs)

  const historyParams = (d: PsDocsFormInput): PsDocsHistoryParams => ({
    docMode: d.docMode as PsDocsHistoryParams["docMode"],
    idPs: d.idPs,
    idPortal: d.idPortal,
    localId: d.localId,
    crmDomain: d.crmDomain,
  })

  function updateProcessDoc(
    id: string,
    patch: Partial<PortalProcessDocState> | ((prev: PortalProcessDocState) => Partial<PortalProcessDocState>)
  ) {
    setProcessDocs((prev) =>
      prev.map((p) => (p.ref.id === id ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p))
    )
  }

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
      const res = await loadProcessDoc({
        credentials,
        idPortal: data.idPortal,
        idPs,
        crmDomain,
        signal,
        // Etapas aparecem uma a uma conforme chegam, em vez de esperar o processo inteiro.
        onStart: (doc, total) => {
          setModel(doc)
          setProgress({ done: 0, total })
        },
        onStage: (doc, done, total) => {
          setModel(doc)
          setProgress({ done, total })
        },
      })
      if (!res.success) {
        setError(res.error)
        toast.error(res.error)
        return
      }
      const allWarnings = res.warnings

      setWarnings(allWarnings)
      setFormOpen(false)
      toast.success("Documentação gerada com sucesso")
      void history.save(`Processo ${idPs}${res.doc.tituloPortal ? ` — ${res.doc.tituloPortal}` : ""}`, historyParams(data), {
        mode: "processo",
        model: res.doc,
        warnings: allWarnings,
        style,
        options: docOptions,
      })
      if (allWarnings.length > 0)
        toast.warning(`${allWarnings.length} aviso(s) durante a leitura da estrutura — confira o resultado.`)
    } finally {
      setLoading(false)
    }
  }

  /** Gera a documentação de UM processo seletivo do portal — chamada em paralelo para todos os
   *  processos ativos, cada uma atualizando só a própria entrada de `processDocs` conforme
   *  progride, para que o usuário não precise esperar todas terminarem para ver as primeiras. */
  async function generateOneProcessDoc(ref: PortalProcessRef, credentials: PsCredentials, idPortal: string, crmDomain: string, signal: AbortSignal) {
    updateProcessDoc(ref.id, { status: "loading" })
    try {
      const res = await loadProcessDoc({
        credentials,
        idPortal,
        idPs: ref.id,
        crmDomain,
        fallbackTitle: ref.name,
        signal,
        onStart: (doc, total) => updateProcessDoc(ref.id, { doc, progress: { done: 0, total } }),
        onStage: (doc, done, total) => updateProcessDoc(ref.id, { doc, progress: { done, total } }),
      })
      if (!res.success) {
        updateProcessDoc(ref.id, { status: "error", error: res.error })
        return
      }
      const { doc, warnings: allWarnings } = res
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
      // "Apenas o portal": only the portal configuration — the selective processes aren't even listed.
      if (docOptions.escopoPortal === "portal") {
        const overviewRes = await fetchPortalOverview({ credentials, idPortal, localId })
        setPortalOverviewLoading(false)
        if (overviewRes.success && overviewRes.overview) {
          setPortalOverview(overviewRes.overview)
          setFormOpen(false)
          toast.success("Documentação do portal gerada com sucesso")
          void history.save(`Portal ${idPortal} — ${overviewRes.overview.geral.nome || "configuração"}`, historyParams(data), {
            mode: "portal",
            overview: overviewRes.overview,
            processDocs: [],
            style,
            options: docOptions,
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
      // Each process reports its own progress in the list below, so the form can step aside now.
      setFormOpen(false)
      toast.success(`Gerando a documentação de ${initial.length} processo(s) seletivo(s)...`)

      // Dispara a geração de cada processo em paralelo, sem aguardar aqui — cada uma atualiza sua
      // própria aba conforme progride.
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

  // A Estilização só aparece depois que o usuário pede para gerar a documentação.
  const showStylePanel =
    docMode === "processo"
      ? loading || !!model || !!error
      : portalSubmitting || portalOverviewLoading || !!portalOverview || processDocs.length > 0

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FileText className="h-5 w-5" /> Gerar documentação
        </h1>
        <p className="text-sm text-muted-foreground">
          Lê a estrutura completa de um processo seletivo (etapas, passos, campos, componentes, ações TOTVS/Rubeus e
          feedbacks) ou de um portal inteiro a partir da sessão do portal admin, e gera a documentação técnica no padrão
          do mapeamento de ficha.
        </p>
      </div>

      <Card>
        <CollapsibleCardHeader
          title="Parâmetros da documentação"
          open={formOpen}
          onToggle={() => setFormOpen((open) => !open)}
          controlsId="ps-docs-form"
          expandLabel="Expandir parâmetros"
          collapseLabel="Recolher parâmetros"
          summary={[
            docMode === "portal" ? `Portal inteiro · ${idPortalValue || "—"}` : `Processo seletivo · ${idPsValue || "—"}`,
            docOptionsSummary(docOptions, docMode === "portal"),
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        <CardContent id="ps-docs-form" hidden={!formOpen}>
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
                Deseja realizar a documentação de um processo seletivo específico ou do portal inteiro?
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

            <DocOptionsPanel value={docOptions} onChange={setDocOptions} showScope={docMode === "portal"} />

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
                Gerar documentação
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

      {docMode === "processo" && model && <ProcessDocResult model={model} warnings={warnings} style={style} options={docOptions} />}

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

      {docMode === "portal" && !portalOverviewLoading && portalOverview && (
        <PortalOverviewPreview overview={portalOverview} style={style} options={docOptions} />
      )}

      {docMode === "portal" && (
        <PortalProcessesCard
          processDocs={processDocs}
          open={processesOpen}
          onToggle={() => setProcessesOpen((open) => !open)}
          controlsId="ps-docs-processes"
          errorFallback="Falha ao gerar a documentação deste processo."
          toolbar={<PortalProcessesExport processDocs={processDocs} portalName={portalOverview?.geral.nome} style={style} options={docOptions} />}
          renderDoc={(doc, p) => <ProcessDocResult model={doc} warnings={p.warnings} style={style} options={docOptions} />}
        />
      )}
    </div>
  )
}

export default function Page() {
  return (
    <ResetOnNavigation>
      <PsDocsPage />
    </ResetOnNavigation>
  )
}
