/**
 * "Gerar documentação" and "Trilhas de lógica" (web rubeus/docs and rubeus/logic-docs): the same
 * reading of portals and processes; what changes is how the result is rendered.
 */
import { Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import {
  Banner,
  Button,
  Card,
  Muted,
  ProgressBar,
  Screen,
  SectionTitle,
  SegmentedControl,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { spacing } from "@/theme/theme"

import { RubeusConnection } from "./connection"
import { DocActions } from "./doc-actions"
import { DEFAULT_STYLE, saveGeneration } from "./history"
import {
  Cancelled,
  cookieReady,
  parseProcessKey,
  processKey,
  readProcess,
  runTitle,
  usePortalProcesses,
  usePortals,
  type PortalOverview,
  type ProcessDocState,
  type ProcessRef,
} from "./portal"

type Mode = "processo" | "portal"
const DEFAULT_OPTIONS = {
  detalhesComponentes: true,
  detalhesCampos: true,
  detalhesAcoesBotao: true,
  escopoPortal: "tudo" as "tudo" | "portal",
  modelo: "resumido" as "resumido" | "detalhado",
  incluirCodigoScript: false,
  estiloCodigo: "claro" as "claro" | "escuro",
}
const FONTS = ["Poppins", "Roboto", "Arial", "Times New Roman", "Calibri"].map((f) => ({ id: f, name: f }))
const COLORS = [
  ["title1Color", "Título 1"],
  ["title2Color", "Título 2"],
  ["title3Color", "Título 3"],
  ["textColor", "Texto normal"],
] as const

type Result =
  | { mode: "processo"; model: ProcessDocState["doc"]; warnings: string[] }
  | { mode: "portal"; overviews: PortalOverview[]; processDocs: ProcessDocState[] }

export function DocsScreen({ tool }: { tool: "DOCS" | "LOGIC_DOCS" }) {
  const logic = tool === "LOGIC_DOCS"
  const [clientId, setClientId] = useState("")
  const [cookie, setCookie] = useState("")
  const [mode, setMode] = useState<Mode>("processo")
  const [idPortals, setPortals] = useState<string[]>([])
  const [processos, setProcessos] = useState<string[]>([])
  const [crmDomain, setCrmDomain] = useState("")
  const [localId, setLocalId] = useState("2")
  const [options, setOptions] = useState(DEFAULT_OPTIONS)
  const [style, setStyle] = useState(DEFAULT_STYLE)
  const [running, setRunning] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [saveWarning, setSaveWarning] = useState<string | null>(null)
  // Leaving the screen stops the reading of the portal.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const left = () => !alive.current

  const portals = usePortals(cookie)
  const portalList = portals.data?.portals ?? []
  const selectedPortals =
    idPortals.length === 0 && portalList.length === 1 ? [String(portalList[0].id)] : idPortals
  const processes = usePortalProcesses(cookie, mode === "processo" ? selectedPortals : [])

  const portalTitle = (id: string) => portalList.find((p) => String(p.id) === id)?.title ?? `Portal ${id}`
  const processOptions = (processes.data?.results ?? []).flatMap((r) =>
    r.processes.map((p) => ({
      id: processKey(r.idPortal, p.id),
      name: `${p.name} (${p.id})`,
      subtitle: portalTitle(r.idPortal),
    }))
  )
  const processErrors = (processes.data?.results ?? []).filter((r) => r.error)

  const connect = (next: string) => {
    if (next === cookie) return
    setCookie(next)
    setPortals([])
    setProcessos([])
  }

  const missing = [
    !cookieReady(cookie) && "sessão Rubeus",
    selectedPortals.length === 0 && "Portal",
    !/^https?:\/\/.+/i.test(crmDomain.trim()) && "Link do CRM",
    mode === "portal" && !/^\d+$/.test(localId.trim()) && "Local ID",
  ].filter(Boolean)

  const save = (title: string, data: Result) => {
    const params = { docMode: mode, idPortals: selectedPortals, processos, localId, crmDomain }
    const stored =
      data.mode === "processo" ? { ...data, style, options } : { ...data, style, options: logic ? DEFAULT_OPTIONS : options }
    void saveGeneration({ clientId, tool, title, params, result: stored }).catch((e) =>
      setSaveWarning(`O resultado não foi salvo no histórico: ${errorMessage(e)}`)
    )
  }

  const single = async (idPortal: string, idPs: string) => {
    const read = await readProcess(
      cookie,
      { idPortal, idPs, crmDomain: crmDomain.trim() },
      (_doc, _warnings, done, total) => setRunning(`Lendo etapas: ${done} de ${total}`),
      left
    )
    const data: Result = { mode: "processo", model: read.doc, warnings: read.warnings }
    setResult(data)
    save(`Processo ${idPs} — ${read.doc.tituloPortal}`, data)
  }

  /** Several processes, one after the other (few requests at a time on Rubeus). */
  const many = async (refs: ProcessRef[], overviews: PortalOverview[]) => {
    let docs: ProcessDocState[] = refs.map((ref) => ({ ref, status: "pending", warnings: [] }))
    const update = (index: number, patch: Partial<ProcessDocState>) => {
      docs = docs.map((d, i) => (i === index ? { ...d, ...patch } : d))
      setResult({ mode: "portal", overviews, processDocs: docs })
    }
    setResult({ mode: "portal", overviews, processDocs: docs })
    for (const [index, ref] of refs.entries()) {
      if (left()) throw new Cancelled()
      setRunning(`Processo ${index + 1} de ${refs.length}: ${ref.name}`)
      update(index, { status: "loading" })
      try {
        const read = await readProcess(
          cookie,
          { idPortal: ref.portal!.id, idPs: ref.id, crmDomain: crmDomain.trim(), name: ref.name },
          (doc, _warnings, done, total) => update(index, { doc, progress: { done, total } }),
          left
        )
        update(index, { status: "done", doc: read.doc, warnings: read.warnings, progress: undefined })
      } catch (e) {
        if (e instanceof Cancelled) throw e
        update(index, { status: "error", error: errorMessage(e), progress: undefined })
      }
    }
    save(runTitle(selectedPortals, overviews, refs.length), { mode: "portal", overviews, processDocs: docs })
  }

  const whole = async (scope: "tudo" | "portal") => {
    setRunning("Lendo a configuração do portal")
    const overviews: PortalOverview[] = []
    const failures: string[] = []
    for (const idPortal of selectedPortals) {
      try {
        const res = await rpcWithTimeout<{ overview?: PortalOverview }>(180_000, "rubeus.portalOverview", cookie, {
          idPortal,
          localId,
        })
        if (res.overview) overviews.push(res.overview)
      } catch (e) {
        failures.push(`${portalTitle(idPortal)}: ${errorMessage(e)}`)
      }
    }
    if (failures.length) setError(failures.join("\n"))
    if (scope === "portal") {
      if (!overviews.length) return
      const data: Result = { mode: "portal", overviews, processDocs: [] }
      setResult(data)
      save(runTitle(selectedPortals, overviews), data)
      return
    }
    const list = await rpcWithTimeout<{ results: { idPortal: string; processes: { id: string; identifier?: string; name: string }[] }[] }>(
      120_000,
      "rubeus.processes",
      cookie,
      selectedPortals
    )
    const refs = list.results.flatMap((r) =>
      r.processes.map((p) => ({
        id: p.id,
        identifier: p.identifier ?? p.id,
        name: p.name,
        portal: { id: r.idPortal, title: portalTitle(r.idPortal) },
      }))
    )
    if (!refs.length) {
      setResult({ mode: "portal", overviews, processDocs: [] })
      setError("Nenhum processo seletivo ativo encontrado.")
      return
    }
    await many(refs, overviews)
  }

  const generate = async () => {
    setError(null)
    setSaveWarning(null)
    setResult(null)
    setRunning("Consultando a Rubeus")
    try {
      if (mode === "portal") await whole(options.escopoPortal)
      else if (processos.length === 0) await whole("tudo")
      else if (processos.length === 1) {
        const { idPortal, idPs } = parseProcessKey(processos[0])
        await single(idPortal, idPs)
      } else {
        await many(
          processos.map((key) => {
            const { idPortal, idPs } = parseProcessKey(key)
            const found = processes.data?.results
              .find((r) => r.idPortal === idPortal)
              ?.processes.find((p) => p.id === idPs)
            return {
              id: idPs,
              identifier: found?.identifier ?? idPs,
              name: found?.name ?? `Processo ${idPs}`,
              portal: { id: idPortal, title: portalTitle(idPortal) },
            }
          }),
          []
        )
      }
    } catch (e) {
      if (!(e instanceof Cancelled)) setError(errorMessage(e))
    } finally {
      setRunning(null)
    }
  }

  const busy = running !== null
  const set = <K extends keyof typeof options>(key: K, value: (typeof options)[K]) =>
    setOptions((o) => ({ ...o, [key]: value }))

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: logic ? "Trilhas de lógica" : "Gerar documentação" }} />
      <RubeusConnection
        clientId={clientId}
        onClient={(id, client) => {
          setClientId(id)
          setResult(null)
          if (client?.linkCrm) setCrmDomain(client.linkCrm)
        }}
        cookie={cookie}
        onCookie={connect}
        disabled={busy}
      />

      <Card>
        <SectionTitle>O que documentar</SectionTitle>
        <SegmentedControl
          options={[
            { value: "processo", label: "Processos" },
            { value: "portal", label: "Portal inteiro" },
          ]}
          value={mode}
          onChange={(value: Mode) => {
            setMode(value)
            setResult(null)
          }}
        />
        <PickerField
          label="Portal"
          required
          multiple
          disabled={busy}
          placeholder={
            !cookieReady(cookie) ? "Conecte o cliente para carregar" : portals.isFetching ? "Carregando…" : "Selecione o portal"
          }
          options={portalList.map((p) => ({ id: String(p.id), name: `${p.title} (${p.id})` }))}
          value={selectedPortals}
          onChange={(ids) => {
            setPortals(ids)
            setProcessos((current) => current.filter((key) => ids.includes(parseProcessKey(key).idPortal)))
          }}
        />
        {portals.isError ? <Banner tone="error" message={errorMessage(portals.error)} /> : null}
        {portals.data?.warning ? <Banner tone="warning" message={portals.data.warning} /> : null}
        {portals.isError ? (
          <Button title="Carregar portais de novo" variant="ghost" compact onPress={() => void portals.refetch()} />
        ) : null}
        {mode === "processo" ? (
          <>
            <PickerField
              label="Processos seletivos"
              multiple
              clearable
              disabled={busy || selectedPortals.length === 0}
              placeholder={processes.isFetching ? "Carregando…" : "Todos"}
              hint="Sem seleção, documenta o portal e todos os processos."
              options={processOptions}
              value={processos}
              onChange={setProcessos}
            />
            {processes.isError ? <Banner tone="error" message={errorMessage(processes.error)} /> : null}
            {processErrors.map((r) => (
              <Banner key={r.idPortal} tone="warning" message={`${portalTitle(r.idPortal)}: ${r.error}`} />
            ))}
          </>
        ) : (
          <TextField label="Local ID" value={localId} onChangeText={setLocalId} keyboardType="number-pad" editable={!busy} />
        )}
        <TextField
          label="Link do CRM"
          required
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
        <SectionTitle>Conteúdo</SectionTitle>
        {mode === "portal" ? (
          <SegmentedControl
            options={[
              { value: "tudo", label: "Portal e processos" },
              { value: "portal", label: "Apenas o portal" },
            ]}
            value={options.escopoPortal}
            onChange={(v: "tudo" | "portal") => set("escopoPortal", v)}
          />
        ) : null}
        {!logic ? (
          <>
            <SegmentedControl
              options={[
                { value: "resumido", label: "Resumido" },
                { value: "detalhado", label: "Detalhado" },
              ]}
              value={options.modelo}
              onChange={(v: "resumido" | "detalhado") => set("modelo", v)}
            />
            {options.modelo === "resumido" ? (
              <SwitchRow
                label="Incluir o código dos scripts"
                value={options.incluirCodigoScript}
                onChange={(v) => set("incluirCodigoScript", v)}
              />
            ) : (
              <>
                <SwitchRow label="Detalhes dos componentes" value={options.detalhesComponentes} onChange={(v) => set("detalhesComponentes", v)} />
                <SwitchRow label="Detalhes dos campos" value={options.detalhesCampos} onChange={(v) => set("detalhesCampos", v)} />
                <SwitchRow label="Detalhes das ações dos botões" value={options.detalhesAcoesBotao} onChange={(v) => set("detalhesAcoesBotao", v)} />
              </>
            )}
            <Muted>Blocos de código</Muted>
            <SegmentedControl
              options={[
                { value: "claro", label: "Claro" },
                { value: "escuro", label: "Escuro" },
              ]}
              value={options.estiloCodigo}
              onChange={(v: "claro" | "escuro") => set("estiloCodigo", v)}
            />
          </>
        ) : null}
        <PickerField
          label="Fonte do título"
          options={FONTS}
          value={[style.titleFont]}
          onChange={(v) => v[0] && setStyle((s) => ({ ...s, titleFont: v[0] }))}
        />
        <PickerField
          label="Fonte do corpo de texto"
          options={FONTS}
          value={[style.bodyFont]}
          onChange={(v) => v[0] && setStyle((s) => ({ ...s, bodyFont: v[0] }))}
        />
        {COLORS.map(([key, label]) => (
          <TextField
            key={key}
            label={`Cor: ${label}`}
            value={style[key]}
            onChangeText={(v) => setStyle((s) => ({ ...s, [key]: v }))}
            autoCapitalize="none"
            autoCorrect={false}
          />
        ))}
      </Card>

      {missing.length ? <Muted>Falta: {missing.join(", ")}.</Muted> : null}
      <Button
        title={logic ? "Gerar trilhas" : "Gerar documentação"}
        icon="document-text-outline"
        loading={busy}
        disabled={busy || missing.length > 0 || !clientId}
        onPress={() => void generate()}
      />
      {running ? (
        <Card>
          <Muted>{running}</Muted>
          <Muted>Mantenha o app aberto nesta tela até terminar.</Muted>
        </Card>
      ) : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {saveWarning ? <Banner tone="warning" message={saveWarning} /> : null}
      {result ? <DocsResult tool={tool} result={result} style={style} options={options} /> : null}
    </Screen>
  )
}

export function DocsResult({
  tool,
  result,
  style,
  options,
}: {
  tool: "DOCS" | "LOGIC_DOCS"
  result: Result
  style: unknown
  options: unknown
}) {
  const logic = tool === "LOGIC_DOCS"
  const warningList = (warnings: string[]) =>
    warnings.length ? <Banner tone="warning" message={`${warnings.length} aviso(s):\n${warnings.join("\n")}`} /> : null
  const processCard = (key: string, doc: ProcessDocState["doc"], title: string) =>
    doc ? (
      <DocActions
        key={key}
        kind={logic ? "logic" : "doc"}
        input={() => ({ docs: [doc], style, options, pageTitle: title })}
      />
    ) : null

  if (result.mode === "processo") {
    if (!result.model) return null
    return (
      <Card>
        <SectionTitle>{result.model.tituloPortal}</SectionTitle>
        <Muted>{result.model.etapas.length} etapa(s)</Muted>
        {warningList(result.warnings)}
        {processCard("model", result.model, result.model.tituloPortal)}
      </Card>
    )
  }

  const ready = result.processDocs.filter((p) => p.status === "done" && p.doc)
  const settled = result.processDocs.every((p) => p.status === "done" || p.status === "error")
  return (
    <View style={{ gap: spacing.md }}>
      {result.overviews.map((overview) => (
        <Card key={String(overview.idPortal)}>
          <SectionTitle>Portal {overview.geral.nome}</SectionTitle>
          {warningList(overview.warnings ?? [])}
          <DocActions
            kind={logic ? "logic" : "overview"}
            input={() => ({ overview, style, options })}
          />
        </Card>
      ))}
      {!logic && settled && ready.length > 1 ? (
        <Card>
          <SectionTitle>Todos os processos ({ready.length})</SectionTitle>
          <DocActions
            kind="doc"
            formats={["preview", "pdf", "docx", "html"]}
            input={() => ({ docs: ready.map((p) => p.doc), style, options })}
          />
        </Card>
      ) : null}
      {result.processDocs.map((item) => (
        <Card key={processKey(item.ref.portal?.id ?? "", item.ref.id)}>
          <SectionTitle>{item.ref.name}</SectionTitle>
          <Muted>
            {[item.ref.portal?.title, `ID ${item.ref.id}`, item.status === "pending" ? "Na fila" : null]
              .filter(Boolean)
              .join(" · ")}
          </Muted>
          {item.status === "loading" ? (
            <ProgressBar value={item.progress?.total ? (item.progress.done / item.progress.total) * 100 : 5} />
          ) : null}
          {item.status === "error" ? <Banner tone="error" message={item.error ?? "Falha ao documentar"} /> : null}
          {item.status === "done" ? (
            <>
              {warningList(item.warnings)}
              {processCard("doc", item.doc, item.ref.name)}
            </>
          ) : null}
        </Card>
      ))}
    </View>
  )
}
