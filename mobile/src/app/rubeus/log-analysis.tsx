/** Análise de logs (web rubeus/log-analysis): search on the portal or in the logs saved on the client. */
import { useQuery } from "@tanstack/react-query"
import { Stack } from "expo-router"
import * as Clipboard from "expo-clipboard"
import { useEffect, useRef, useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { rpcCancellable, rpcWithTimeout } from "@/api/rpc"
import { apiStream } from "@/api/stream"
import { DateField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import {
  Badge,
  Banner,
  Button,
  Card,
  Muted,
  Row,
  Screen,
  SectionTitle,
  SegmentedControl,
  TextField,
} from "@/components/ui"
import { formatDateTime, localDateToYmd } from "@/lib/format"
import { shareBase64, shareText } from "@/lib/files"
import { RubeusConnection } from "@/modules/rubeus/connection"
import { saveGeneration } from "@/modules/rubeus/history"
import { LogDetailView, type LogDetail } from "@/modules/rubeus/log-detail"
import {
  cookieMark,
  cookieReady,
  parseCookie,
  parseProcessKey,
  processKey,
  type Portal,
  type PortalProcesses,
} from "@/modules/rubeus/portal"
import { spacing } from "@/theme/theme"

type LogRow = {
  id: number
  description: string | null
  portal_title: string | null
  duration: number | null
  selective_process_title: string | null
  created_at: string
  categories_title: string | null
  categories_id: string | null
  log_type_id: number | null
  person_name: string | null
}
type LogType = "error" | "info" | "all"
type Status = "new" | "same" | "changed"
type ExportField = { key: string; label: string; group: "table" | "detail" }
type Search = { rows: LogRow[]; source: "api" | "db"; subtitle: string }

const PAGE = 30
const NEEDS_DETAIL = (field: ExportField) => field.group === "detail" && field.key !== "ps_id"

export default function LogAnalysisScreen() {
  const toast = useToast()
  const [clientId, setClientId] = useState("")
  const [cookie, setCookie] = useState("")
  const [portalIds, setPortalIds] = useState<string[]>([])
  const [processKeys, setProcessKeys] = useState<string[]>([])
  const [type, setType] = useState<LogType>("error")
  const [from, setFrom] = useState(() => localDateToYmd(new Date()))
  const [to, setTo] = useState(() => localDateToYmd(new Date()))
  const [minDuration, setMinDuration] = useState("0")
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [search, setSearch] = useState<Search | null>(null)
  const [status, setStatus] = useState<Record<number, Status>>({})
  const [category, setCategory] = useState("")
  const [rowType, setRowType] = useState("")
  const [shown, setShown] = useState(PAGE)
  const [open, setOpen] = useState<number | null>(null)
  const [details, setDetails] = useState<Record<number, LogDetail | string>>({})
  const [fields, setFields] = useState<string[] | null>(null)
  const controller = useRef<AbortController | null>(null)
  const searchAbort = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      controller.current?.abort()
      searchAbort.current?.abort()
    },
    []
  )

  const ready = cookieReady(cookie)
  const portals = useQuery({
    queryKey: ["rubeus-log-portals", cookieMark(cookie)],
    queryFn: () => rpcWithTimeout<{ portals: Portal[]; warning?: string }>(90_000, "rubeus.logs.portals", cookie),
    enabled: ready,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
  const portalList = portals.data?.portals ?? []
  const selected = portalIds.length === 0 && portalList.length === 1 ? [String(portalList[0].id)] : portalIds
  const processes = useQuery({
    queryKey: ["rubeus-log-processes", cookieMark(cookie), selected],
    queryFn: () => rpcWithTimeout<{ results: PortalProcesses[] }>(120_000, "rubeus.logs.processes", cookie, selected),
    enabled: ready && selected.length > 0,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
  const exportFields = useQuery({
    queryKey: ["rubeus-log-fields"],
    queryFn: () => rpcWithTimeout<ExportField[]>(30_000, "rubeus.logs.exportFields"),
    staleTime: Infinity,
  })
  const allFields = exportFields.data ?? []
  const chosen = fields ?? allFields.filter((f) => f.group === "table").map((f) => f.key)

  const portalTitle = (id: string) => portalList.find((p) => String(p.id) === id)?.title ?? `Portal ${id}`
  const minMs = Number(minDuration.replace(",", ".")) > 0 ? Number(minDuration.replace(",", ".")) * 1000 : undefined

  const reset = () => {
    setSearch(null)
    setStatus({})
    setDetails({})
    setOpen(null)
    setCategory("")
    setRowType("")
    setShown(PAGE)
    setError(null)
    setWarning(null)
  }

  const summary = () => {
    const portal =
      selected.length === 0 ? "Todos os portais" : selected.length === 1 ? portalTitle(selected[0]) : `${selected.length} portais`
    const period = from && to ? (from === to ? br(from) : `${br(from)} a ${br(to)}`) : "mais recentes"
    return `${portal}${processKeys.length ? ` · ${processKeys.length} processo(s)` : ""} · ${period}`
  }

  const run = async (label: string, task: () => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const store = async (rows: LogRow[]) => {
    try {
      const res = await rpcWithTimeout<{ status: Record<number, Status> }>(120_000, "rubeus.logs.store", clientId, rows)
      setStatus(res.status)
      const values = Object.values(res.status)
      const created = values.filter((v) => v === "new").length
      toast(`${created} log(s) novo(s) salvo(s) no cliente`)
    } catch (e) {
      setWarning(`Os logs não foram salvos no cliente: ${errorMessage(e)}`)
    }
  }

  const searchPortal = () =>
    run("search", async () => {
      reset()
      const params = {
        portals: selected.map((id) => ({ id: Number(id), title: portalTitle(id) })),
        processes: processKeys.map((key) => {
          const { idPortal, idPs } = parseProcessKey(key)
          const found = processes.data?.results.find((r) => r.idPortal === idPortal)?.processes.find((p) => p.id === idPs)
          return { id: Number(idPs), name: found?.name ?? `Processo ${idPs}` }
        }),
        from: from || undefined,
        to: to || from || undefined,
        type,
        minDuration: Number(minDuration) || 0,
      }
      const abort = new AbortController()
      searchAbort.current = abort
      const res = await rpcCancellable<{ logs: LogRow[]; categories: unknown[]; warning?: string }>(
        abort.signal,
        240_000,
        "rubeus.logs.search",
        cookie,
        {
          type,
          from: params.from,
          to: params.to,
          portalIds: selected.map(Number),
          processos: processKeys,
          minDurationMs: minMs,
        }
      ).catch((e) => {
        if (abort.signal.aborted) return null
        throw e
      })
      if (!res) return toast("Busca cancelada")
      setSearch({ rows: res.logs, source: "api", subtitle: summary() })
      setWarning(res.warning ?? null)
      if (res.logs.length) await store(res.logs)
      void saveGeneration({
        clientId,
        tool: "LOG_ANALYSIS",
        title: `${summary()} (${res.logs.length} log${res.logs.length === 1 ? "" : "s"})`,
        params,
        result: { logs: res.logs, categories: res.categories },
      }).catch((e) => setWarning(`Não foi salvo no histórico: ${errorMessage(e)}`))
    })

  const searchStored = () =>
    run("stored", async () => {
      reset()
      const res = await rpcWithTimeout<{ logs: { row: LogRow }[] }>(120_000, "rubeus.logs.stored", clientId, {
        portalIds: selected.length ? selected.map(Number) : undefined,
        selectiveProcessIds: processKeys.length ? processKeys.map((k) => Number(parseProcessKey(k).idPs)) : undefined,
        from: from || undefined,
        to: to || from || undefined,
        type: type === "all" ? undefined : type,
        minDurationMs: minMs,
      })
      setSearch({ rows: res.logs.map((l) => l.row), source: "db", subtitle: summary() })
    })

  const sync = () => {
    const changed = (search?.rows ?? []).filter((r) => status[r.id] === "changed")
    Alert.alert("Sincronizar", `Substituir os ${changed.length} log(s) salvos pelos desta consulta?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Sincronizar",
        onPress: () =>
          void run("sync", async () => {
            await rpcWithTimeout(120_000, "rubeus.logs.sync", clientId, changed)
            setStatus((s) => ({ ...s, ...Object.fromEntries(changed.map((r) => [r.id, "same" as const])) }))
            toast("Logs sincronizados")
          }),
      },
    ])
  }

  const loadDetail = async (row: LogRow) => {
    if (open === row.id) return setOpen(null)
    setOpen(row.id)
    if (details[row.id] && typeof details[row.id] !== "string") return
    try {
      let detail: LogDetail | undefined
      if (search?.source === "db") {
        const res = await rpcWithTimeout<{ details: LogDetail[] }>(60_000, "rubeus.logs.storedDetails", clientId, [row.id])
        detail = res.details[0]
      }
      if (!detail) {
        if (!ready || !row.categories_id) throw new Error("Conecte o cliente para ler o detalhe no portal.")
        const res = await rpcWithTimeout<{ log: LogDetail }>(90_000, "rubeus.logs.detail", cookie, row.categories_id, row.id)
        detail = res.log
        void rpcWithTimeout(60_000, "rubeus.logs.saveDetail", clientId, detail).catch(() => undefined)
      }
      setDetails((d) => ({ ...d, [row.id]: detail! }))
    } catch (e) {
      setDetails((d) => ({ ...d, [row.id]: errorMessage(e) }))
    }
  }

  const rows = (search?.rows ?? []).filter(
    (r) =>
      (!category || (r.categories_title ?? "—") === category) &&
      (!rowType || (r.log_type_id === 1 ? "Erro" : "Info") === rowType)
  )

  /** Details of every exported log: stored ones first, the rest read from the portal in one stream. */
  const collectDetails = async (list: LogRow[]) => {
    const found = new Map<number, LogDetail>()
    for (const row of list) {
      const known = details[row.id]
      if (known && typeof known !== "string") found.set(row.id, known)
    }
    if (search?.source === "db") {
      const missing = list.filter((r) => !found.has(r.id)).map((r) => r.id)
      for (let i = 0; i < missing.length; i += 200) {
        const res = await rpcWithTimeout<{ details: LogDetail[] }>(120_000, "rubeus.logs.storedDetails", clientId, missing.slice(i, i + 200))
        res.details.forEach((d) => found.set(d.id, d))
      }
    }
    const items = list.filter((r) => !found.has(r.id) && r.categories_id).map((r) => ({ id: r.id, categoriesId: r.categories_id! }))
    if (!items.length) return [...found.values()]
    if (!ready) throw new Error("Conecte o cliente para ler os detalhes no portal.")
    controller.current = new AbortController()
    let done = 0
    let failure = ""
    await apiStream<{ type: string; log?: LogDetail; error?: string }>(
      "/stream/rubeus-logs/details",
      { credentials: parseCookie(cookie), items },
      (event) => {
        if (event.type === "detail" && event.log) found.set(event.log.id, event.log)
        if (event.type === "error") failure = event.error ?? "Falha ao ler os detalhes"
        if (event.type === "detail" || event.type === "failed") setBusy(`Detalhes: ${++done} de ${items.length}`)
      },
      controller.current.signal
    )
    if (failure) throw new Error(failure)
    return [...found.values()]
  }

  const exportAs = (format: "xlsx" | "csv" | "pdf" | "tsv") =>
    run(format, async () => {
      const needs = allFields.some((f) => NEEDS_DETAIL(f) && chosen.includes(f.key))
      const file = await rpcWithTimeout<{ name: string; text?: string; base64?: string }>(180_000, "rubeus.logs.export", {
        format,
        rows,
        details: needs ? await collectDetails(rows) : [],
        keys: chosen,
        subtitle: search?.subtitle,
      })
      if (format === "tsv") {
        await Clipboard.setStringAsync(file.text ?? "")
        toast("Copiado: cole no Google Sheets")
      } else if (file.base64) await shareBase64(file.base64, file.name)
      else await shareText(file.text ?? "", file.name)
    })

  const working = busy !== null
  const changed = Object.values(status).filter((v) => v === "changed").length

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Análise de logs" }} />
      <RubeusConnection
        clientId={clientId}
        onClient={(id) => {
          setClientId(id)
          reset()
        }}
        cookie={cookie}
        onCookie={(next) => {
          if (next === cookie) return
          setCookie(next)
          setPortalIds([])
          setProcessKeys([])
        }}
        disabled={working}
      />

      <Card>
        <SectionTitle>Filtros</SectionTitle>
        <PickerField
          label="Portal"
          required
          multiple
          disabled={working}
          placeholder={!ready ? "Conecte o cliente para carregar" : portals.isFetching ? "Carregando…" : "Selecione o portal"}
          options={portalList.map((p) => ({ id: String(p.id), name: `${p.title} (${p.id})` }))}
          value={selected}
          onChange={(ids) => {
            setPortalIds(ids)
            setProcessKeys((k) => k.filter((key) => ids.includes(parseProcessKey(key).idPortal)))
          }}
        />
        {portals.isError ? <Banner tone="error" message={errorMessage(portals.error)} /> : null}
        <PickerField
          label="Processos seletivos"
          multiple
          clearable
          disabled={working || !selected.length}
          placeholder={processes.isFetching ? "Carregando…" : "Todos"}
          options={(processes.data?.results ?? []).flatMap((r) =>
            r.processes.map((p) => ({ id: processKey(r.idPortal, p.id), name: `${p.name} (${p.id})`, subtitle: portalTitle(r.idPortal) }))
          )}
          value={processKeys}
          onChange={setProcessKeys}
        />
        <SegmentedControl
          options={[
            { value: "error", label: "Erro" },
            { value: "info", label: "Info" },
            { value: "all", label: "Todos" },
          ]}
          value={type}
          onChange={setType}
        />
        <DateField label="De" value={from} onChange={setFrom} />
        <DateField label="Até" value={to} onChange={setTo} />
        <TextField label="Duração mínima (s, até 30)" value={minDuration} onChangeText={setMinDuration} keyboardType="decimal-pad" />
      </Card>

      <Button
        title="Consultar no portal"
        icon="search-outline"
        loading={busy === "search"}
        disabled={working || !clientId || !ready || !selected.length || (!!from && !!to && from > to)}
        onPress={() => void searchPortal()}
      />
      {busy === "search" ? (
        <Button title="Cancelar busca" icon="close-outline" variant="ghost" onPress={() => searchAbort.current?.abort()} />
      ) : null}
      <Button
        title="Ver logs salvos no cliente"
        icon="server-outline"
        variant="secondary"
        loading={busy === "stored"}
        disabled={working || !clientId}
        onPress={() => void searchStored()}
      />
      {error ? <Banner tone="error" message={error} /> : null}
      {warning ? <Banner tone="warning" message={warning} /> : null}

      {search ? (
        <>
          <Card>
            <SectionTitle>
              {rows.length} log(s) {search.source === "db" ? "salvos no cliente" : "do portal"}
            </SectionTitle>
            <Muted>{search.subtitle}</Muted>
            {changed ? (
              <Button title={`Sincronizar ${changed} com diferenças`} variant="secondary" compact disabled={working} onPress={sync} />
            ) : null}
            <PickerField
              label="Categoria"
              clearable
              placeholder="Todas"
              options={[...new Set(search.rows.map((r) => r.categories_title ?? "—"))].sort().map((c) => ({ id: c, name: c }))}
              value={category ? [category] : []}
              onChange={(v) => {
                setCategory(v[0] ?? "")
                setShown(PAGE)
              }}
            />
            <PickerField
              label="Tipo"
              clearable
              placeholder="Todos"
              options={[
                { id: "Erro", name: "Erro" },
                { id: "Info", name: "Info" },
              ]}
              value={rowType ? [rowType] : []}
              onChange={(v) => {
                setRowType(v[0] ?? "")
                setShown(PAGE)
              }}
            />
            <PickerField
              label="Campos para exportar"
              multiple
              options={allFields.map((f) => ({ id: f.key, name: f.label, subtitle: f.group === "detail" ? "Do detalhe do log" : undefined }))}
              value={chosen}
              onChange={setFields}
            />
            <Row wrap gap={spacing.sm}>
              {(["xlsx", "csv", "pdf", "tsv"] as const).map((format) => (
                <Button
                  key={format}
                  title={format === "tsv" ? "Copiar p/ Sheets" : `.${format}`}
                  variant="secondary"
                  compact
                  disabled={working || !rows.length || !chosen.length}
                  onPress={() => void exportAs(format)}
                />
              ))}
            </Row>
            {working ? <Muted>{busy?.startsWith("Detalhes") ? busy : "Aguarde…"}</Muted> : null}
          </Card>
          {rows.slice(0, shown).map((r) => (
            <Card key={r.id}>
              <Row wrap gap={spacing.sm}>
                <Badge label={r.log_type_id === 1 ? "Erro" : "Info"} color={r.log_type_id === 1 ? "#ef4444" : "#3b82f6"} />
                {status[r.id] === "changed" ? <Badge label="Diferente do salvo" color="#f59e0b" /> : null}
                {status[r.id] === "same" ? <Badge label="Já salvo" color="#22c55e" /> : null}
              </Row>
              <SectionTitle>{r.description || "Sem descrição"}</SectionTitle>
              <Muted>
                {[
                  formatDateTime(r.created_at),
                  r.categories_title,
                  r.portal_title,
                  r.selective_process_title,
                  r.person_name,
                  r.duration != null ? `${(r.duration / 1000).toLocaleString("pt-BR")} s` : null,
                  `ID ${r.id}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Muted>
              <Button title={open === r.id ? "Fechar detalhe" : "Ver detalhe"} variant="ghost" compact onPress={() => void loadDetail(r)} />
              {open === r.id ? (
                !details[r.id] ? (
                  <Muted>Carregando…</Muted>
                ) : typeof details[r.id] === "string" ? (
                  <Banner tone="error" message={details[r.id] as string} />
                ) : (
                  <LogDetailView detail={details[r.id] as LogDetail} logId={r.id} />
                )
              ) : null}
            </Card>
          ))}
          {rows.length > shown ? <Button title="Mostrar mais" variant="ghost" onPress={() => setShown((n) => n + PAGE)} /> : null}
        </>
      ) : null}
    </Screen>
  )
}

const br = (ymd: string) => ymd.split("-").reverse().join("/")
