/** TOTVS RM › Relatórios (web totvs/reports): list, set filters/parameters, generate and share. */
import { Stack } from "expo-router"
import { useState } from "react"
import { Alert, View } from "react-native"

import { api, errorMessage } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { Badge, Banner, Button, Card, EmptyState, ErrorState, Muted, ProgressBar, Row, Screen, SectionTitle, SkeletonList, TextField } from "@/components/ui"
import { shareBase64 } from "@/lib/files"
import { spacing } from "@/theme/theme"

type Options = {
  clients: { id: string; name: string }[]
  tbcs: { id: string; name: string; link: string; clientId: string }[]
  sistemas: { id: string; code: string; internalName: string; externalName: string }[]
}
type Report = { codColigada: number; codSistema: string; codReport: string; codigo: string; nome: string }
type Par = Record<string, unknown>
type Field = { parIndex: number; table: string; column: string; value: string }
type Info = { filters: Par[]; parameters: Par[] }
type StepKey = "generate" | "poll" | "download"
type Step = { status: "pending" | "running" | "done" | "error"; detail?: string }

const BUDGET_MS = 120_000
const STEPS: [StepKey, string][] = [["generate", "Gerar relatório"], ["poll", "Verificar status"], ["download", "Baixar arquivo"]]
const STEP_BADGE = { pending: ["Pendente", "#64748b"], running: ["Executando…", "#3b82f6"], done: ["Concluído", "#22c55e"], error: ["Erro", "#ef4444"] } as const
const initialSteps = (): Record<StepKey, Step> => ({ generate: { status: "pending" }, poll: { status: "pending" }, download: { status: "pending" } })

const post = <T,>(op: string, body: unknown, timeoutMs = 90_000) =>
  api<T>(`/stream/tbc-reports/${op}`, { method: "POST", body, timeoutMs })

const keyOf = (r: Report) => `${r.codSistema}::${r.codReport}`
const labelOf = (par: Par) => String(par.Description || par.ParamName || par.BandName || "Item")
const valueOf = (par: Par) => {
  const value = par.Value
  if (typeof value === "string") return value
  return value && typeof value === "object" ? String((value as Par)["#text"] ?? "") : ""
}
const withValue = (par: Par, text: string): Par =>
  par.Value && typeof par.Value === "object" ? { ...par, Value: { ...(par.Value as Par), "#text": text } } : { ...par, Value: text }

export default function ReportsScreen() {
  const { can } = useSession()
  const allowed = can("tbc_reports", "execute")
  const options = useRpc<Options>("reports.screen", [], { enabled: allowed })
  const [clientId, setClientId] = useState("")
  const [tbcId, setTbcId] = useState("")
  const [coligada, setColigada] = useState("1")
  const [sistemaId, setSistemaId] = useState("")
  const [reports, setReports] = useState<Report[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [info, setInfo] = useState<Info | null>(null)
  const [fields, setFields] = useState<Field[]>([])
  const [edits, setEdits] = useState<Record<number, string>>({})
  const [fileName, setFileName] = useState("Relatorio.pdf")
  const [steps, setSteps] = useState(initialSteps)
  const [progress, setProgress] = useState<number | null>(null)
  const [mode, setMode] = useState<"async" | "sync" | null>(null)
  const [file, setFile] = useState<{ base64: string; fileName: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const title = <Stack.Screen options={{ title: "Relatórios" }} />

  if (!allowed || options.isPending || options.isError) {
    return (
      <Screen>
        {title}
        {!allowed ? (
          <EmptyState icon="lock-closed-outline" title="Sem permissão" message="Você não pode gerar relatórios." />
        ) : options.isError ? (
          <ErrorState message={errorMessage(options.error)} onRetry={() => void options.refetch()} />
        ) : (
          <SkeletonList height={56} />
        )}
      </Screen>
    )
  }
  const { clients, tbcs, sistemas } = options.data
  const tbcsForClient = tbcs.filter((t) => t.clientId === clientId)

  const clearReports = () => {
    setReports([])
    setReport(null)
    setInfo(null)
  }
  const guard = async (title: string, work: () => Promise<void>) => {
    setBusy(true)
    try {
      await work()
    } catch (error) {
      Alert.alert(title, errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  const list = () =>
    guard("Listar relatórios", async () => {
      setReport(null)
      setInfo(null)
      // GetReportList expects the module's full display name, not the Sistema's short code.
      const codSistema = sistemas.find((s) => s.id === sistemaId)?.externalName
      const result = await post<{ reports: Report[] }>("list", { tbcId, codColigada: Number(coligada), codSistema })
      setReports([...result.reports].sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })))
    })
  const select = (next: Report | null) => {
    setReport(next)
    setInfo(null)
    setEdits({})
    if (!next) return
    void guard("Relatório", async () => {
      const result = await post<Info>("info", { tbcId, codColigada: Number(coligada), codSistema: next.codSistema, codReport: next.codReport })
      setFields(result.filters.length ? await rpc<Field[]>("reports.fields", result.filters) : [])
      setInfo(result)
    })
  }

  const generate = async () => {
    if (!report) return
    const deadline = Date.now() + BUDGET_MS
    const remaining = () => deadline - Date.now()
    const step = (key: StepKey, value: Step) => setSteps((prev) => ({ ...prev, [key]: value }))
    let current: StepKey = "generate"
    setSteps(initialSteps())
    setFile(null)
    setMode(null)
    setBusy(true)
    setProgress(0)
    const timer = setInterval(() => setProgress(Math.min(100, ((BUDGET_MS - remaining()) / BUDGET_MS) * 100)), 500)
    try {
      step("generate", { status: "running" })
      const changed = Object.entries(edits).map(([index, next]) => ({ ...fields[Number(index)], next }))
      const filters = changed.length ? await rpc<Par[]>("reports.apply", info?.filters ?? [], changed) : (info?.filters ?? [])
      const generated = await post<{ mode: "async" | "sync"; guid: string }>("generate", {
        tbcId,
        codColigada: Number(coligada),
        codSistema: report.codSistema,
        codReport: report.codReport,
        fileName,
        filters,
        parameters: info?.parameters ?? [],
        timeout: Math.min(remaining(), 20_000),
      })
      setMode(generated.mode)
      step("generate", { status: "done", detail: generated.mode === "async" ? "Assíncrono" : "Síncrono (fallback)" })
      let guid = generated.guid
      current = "poll"
      if (generated.mode === "async") {
        step("poll", { status: "running" })
        for (;;) {
          if (remaining() <= 0) throw new Error("Orçamento de 120s excedido durante a verificação de status")
          const status = await post<{ status: "wait" | "done" | "error"; resultGuid?: string; message?: string }>("status", {
            tbcId,
            guid: generated.guid,
            timeout: Math.min(remaining(), 20_000),
          })
          if (status.status === "done") {
            guid = status.resultGuid || generated.guid
            break
          }
          if (status.status === "error") throw new Error(status.message || "Erro ao gerar o relatório")
          await new Promise((resolve) => setTimeout(resolve, 2000))
        }
        step("poll", { status: "done" })
      } else {
        step("poll", { status: "done", detail: "Não necessário (síncrono)" })
      }
      current = "download"
      step("download", { status: "running" })
      if (remaining() <= 0) throw new Error("Orçamento de 120s excedido antes do download")
      const result = await post<{ base64: string; fileName: string }>("download", { tbcId, guid, fileName, timeout: Math.min(remaining(), 20_000) })
      step("download", { status: "done" })
      if (result.base64) {
        const downloaded = { base64: result.base64, fileName: result.fileName || fileName }
        setFile(downloaded)
        await shareBase64(downloaded.base64, downloaded.fileName)
      }
    } catch (error) {
      step(current, { status: "error", detail: errorMessage(error) })
      Alert.alert("Gerar relatório", errorMessage(error))
    } finally {
      clearInterval(timer)
      setProgress(null)
      setBusy(false)
    }
  }

  const started = Object.values(steps).some((s) => s.status !== "pending")

  return (
    <Screen>
      {title}
      <Muted>Gera relatórios TOTVS RM via TBC Web Services: listar, configurar filtros e parâmetros, gerar e baixar.</Muted>
      <SectionTitle>Conexão</SectionTitle>
      <PickerField
        label="Cliente"
        options={clients}
        value={clientId ? [clientId] : []}
        onChange={(ids) => {
          const next = ids[0] ?? ""
          if (next === clientId) return
          setClientId(next)
          clearReports()
          const own = tbcs.filter((t) => t.clientId === next)
          setTbcId(own.length === 1 ? own[0].id : "")
        }}
      />
      <PickerField
        label={clientId ? "TBC" : "TBC (selecione um cliente primeiro)"}
        options={tbcsForClient.map((t) => ({ id: t.id, name: `${t.name} | ${t.link}` }))}
        value={tbcId ? [tbcId] : []}
        onChange={(ids) => {
          if ((ids[0] ?? "") !== tbcId) clearReports()
          setTbcId(ids[0] ?? "")
        }}
      />
      <TextField label="Coligada" value={coligada} onChangeText={setColigada} keyboardType="number-pad" />
      <PickerField
        label="Sistema (vazio = todos)"
        clearable
        options={sistemas.map((s) => ({ id: s.id, name: `${s.code} - ${s.externalName} (${s.internalName})` }))}
        value={sistemaId ? [sistemaId] : []}
        onChange={(ids) => setSistemaId(ids[0] ?? "")}
      />
      <Button title="Listar relatórios" icon="list" loading={busy && !report} disabled={!tbcId || coligada === ""} onPress={() => void list()} />

      {reports.length ? (
        <>
          <SectionTitle>Relatório</SectionTitle>
          <PickerField
            label={`Relatório (${reports.length})`}
            options={reports.map((r) => ({ id: keyOf(r), name: `${r.codigo} - ${r.nome} (${r.codReport})` }))}
            value={report ? [keyOf(report)] : []}
            onChange={(ids) => select(reports.find((r) => keyOf(r) === ids[0]) ?? null)}
          />
          <TextField label="Nome do arquivo" value={fileName} onChangeText={setFileName} autoCorrect={false} />
        </>
      ) : null}
      {report && !info && busy ? <SkeletonList height={48} /> : null}
      {info && !info.filters.length && !info.parameters.length ? <Muted>Este relatório não possui filtros ou parâmetros configuráveis.</Muted> : null}
      {info?.filters.length ? (
        <>
          <SectionTitle>Filtros</SectionTitle>
          {fields.length
            ? fields.map((f, i) => (
                <TextField key={`${f.parIndex}:${f.table}.${f.column}`} label={`${f.table}.${f.column}`} value={edits[i] ?? f.value} onChangeText={(t) => setEdits({ ...edits, [i]: t })} autoCorrect={false} />
              ))
            : info.filters.map((par, i) => (
                <TextField key={i} label={labelOf(par)} value={valueOf(par)} onChangeText={(t) => setInfo({ ...info, filters: info.filters.map((p, n) => (n === i ? withValue(p, t) : p)) })} autoCorrect={false} />
              ))}
        </>
      ) : null}
      {info?.parameters.length ? (
        <>
          <SectionTitle>Parâmetros</SectionTitle>
          {info.parameters.map((par, i) => (
            <TextField key={i} label={labelOf(par)} value={valueOf(par)} onChangeText={(t) => setInfo({ ...info, parameters: info.parameters.map((p, n) => (n === i ? withValue(p, t) : p)) })} autoCorrect={false} />
          ))}
        </>
      ) : null}
      {report ? (
        <Button title="Gerar relatório" icon="document-text-outline" loading={busy} disabled={!info || !fileName.trim()} onPress={() => void generate()} />
      ) : null}

      {started ? (
        <Card style={{ gap: spacing.sm }}>
          <Row style={{ justifyContent: "space-between" }}>
            <SectionTitle>Progresso da geração</SectionTitle>
            {mode ? <Badge label={mode === "async" ? "Assíncrono" : "Síncrono"} color="#64748b" /> : null}
          </Row>
          {progress !== null ? <ProgressBar value={progress} /> : null}
          {STEPS.map(([key, label]) => (
            <View key={key} style={{ gap: 2 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Muted>{label}</Muted>
                <Badge label={STEP_BADGE[steps[key].status][0]} color={STEP_BADGE[steps[key].status][1]} />
              </Row>
              {steps[key].detail ? <Muted>{steps[key].detail}</Muted> : null}
            </View>
          ))}
          {file ? (
            <>
              <Banner tone="success" message="Relatório gerado." />
              <Button title={`Baixar novamente (${file.fileName})`} icon="download-outline" variant="secondary" onPress={() => void shareBase64(file.base64, file.fileName)} />
            </>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  )
}
