/**
 * Import and export of the RM data dictionary and table relationships (the web's import dialogs and
 * export menu): the file is read here and sent in batches — start, batches, finish — so "replace"
 * only removes the old rows after everything was written.
 */
import { useQueryClient } from "@tanstack/react-query"
import { Stack, useLocalSearchParams } from "expo-router"
import { useEffect, useState } from "react"
import { Alert } from "react-native"

import { api, ApiError, authorizedUrl, errorMessage } from "@/api/client"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import {
  Banner,
  Button,
  Card,
  EmptyState,
  Muted,
  ProgressBar,
  Screen,
  SectionTitle,
  SegmentedControl,
} from "@/components/ui"
import { useOptions } from "@/crud/options"
import { pickSheet, shareDownload } from "@/lib/files"
import { formatNumber, todayYmd } from "@/lib/format"
import { parseRmFile, type Parsed, type RmFileKind } from "@/lib/rm-files"

const BATCH = 5000

const KINDS = {
  dictionary: {
    title: "Dicionário: arquivos",
    resource: "totvs_dictionary",
    columns: "TABELA, COLUNA e DESCRICAO. A linha com COLUNA = # é a descrição da própria tabela.",
    fileName: "dicionario-totvs",
    tables: "dictionary.tables",
    filters: [{ key: "table", label: "Tabela" }],
  },
  "table-links": {
    title: "Relacionamentos: arquivos",
    resource: "totvs_table_links",
    columns: "MASTERTABLE, CHILDTABLE, MASTERFIELD e CHILDFIELD. Vários campos separados por vírgula.",
    fileName: "relacionamentos-totvs",
    tables: "tableLinks.tables",
    filters: [
      { key: "masterTable", label: "Tabela mestre" },
      { key: "childTable", label: "Tabela filha" },
    ],
  },
} as const

type Picked = Parsed & { name: string }
type Summary = { inserted: number; updated: number; removed: number; total: number; mode: "merge" | "replace" }

/** One step of the import, tried again once on a network or server error (batches are upserts). */
async function step<T>(kind: RmFileKind, body: unknown): Promise<T> {
  const run = () => api<T>(`/stream/totvs-${kind}/import`, { method: "POST", body, timeoutMs: 300_000 })
  try {
    return await run()
  } catch (error) {
    if (!(error instanceof ApiError) || (error.status !== 0 && error.status < 500)) throw error
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return run()
  }
}

export default function RmFilesScreen() {
  const params = useLocalSearchParams<{ kind?: string }>()
  const kind: RmFileKind = params.kind === "table-links" ? "table-links" : "dictionary"
  const config = KINDS[kind]
  const { can } = useSession()
  if (!can(config.resource, "read")) return <EmptyState icon="lock-closed-outline" title="Sem permissão" />
  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: config.title }} />
      {can(config.resource, "create") ? <ImportCard kind={kind} canReplace={can(config.resource, "delete")} /> : null}
      <ExportCard kind={kind} />
    </Screen>
  )
}

function ImportCard({ kind, canReplace }: { kind: RmFileKind; canReplace: boolean }) {
  const queryClient = useQueryClient()
  const [picked, setPicked] = useState<Picked | null>(null)
  const [mode, setMode] = useState<"merge" | "replace">("merge")
  const [busy, setBusy] = useState<"reading" | "sending" | null>(null)
  const [done, setDone] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)

  const choose = async () => {
    setError(null)
    setSummary(null)
    try {
      const file = await pickSheet()
      if (!file) return
      setBusy("reading")
      // Lets the spinner show before the (synchronous) parse.
      await new Promise((resolve) => setTimeout(resolve, 50))
      const parsed = parseRmFile(kind, file.bytes)
      if (!parsed.rows.length) throw new Error(`Nenhuma linha válida — o arquivo precisa das colunas ${KINDS[kind].columns}`)
      setPicked({ ...parsed, name: file.name })
    } catch (e) {
      setPicked(null)
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const send = async () => {
    if (!picked) return
    setBusy("sending")
    setError(null)
    setSummary(null)
    setDone(0)
    try {
      const { startedAt } = await step<{ startedAt: string }>(kind, {
        step: "start",
        mode,
        fileName: picked.name,
        total: picked.rows.length,
      })
      let inserted = 0
      let updated = 0
      for (let from = 0; from < picked.rows.length; from += BATCH) {
        const result = await step<{ inserted: number; updated: number }>(kind, {
          step: "batch",
          rows: picked.rows.slice(from, from + BATCH),
        })
        inserted += result.inserted
        updated += result.updated
        setDone(Math.min(from + BATCH, picked.rows.length))
      }
      const fin = await step<{ removed: number; total: number }>(kind, {
        step: "finish",
        mode,
        startedAt,
        fileName: picked.name,
        read: picked.read,
        skipped: picked.skipped,
        inserted,
        updated,
      })
      setSummary({ mode, inserted, updated, removed: fin.removed, total: fin.total })
      setPicked(null)
      void queryClient.invalidateQueries({ queryKey: ["rpc"] })
    } catch (e) {
      const message = errorMessage(e)
      setError(mode === "replace" ? `${message} Nenhum registro anterior foi removido.` : message)
    } finally {
      setBusy(null)
    }
  }

  const start = () => {
    if (mode !== "replace") return void send()
    Alert.alert(
      "Substituir tudo?",
      "Todos os registros atuais serão apagados e trocados pelo conteúdo do arquivo (inclusive os editados manualmente).",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Substituir", style: "destructive", onPress: () => void send() },
      ]
    )
  }

  return (
    <Card>
      <SectionTitle>Importar</SectionTitle>
      <Muted>Arquivo .csv ou .xlsx com as colunas {KINDS[kind].columns}</Muted>
      <Button
        title={picked ? picked.name : "Escolher arquivo"}
        icon="document-attach-outline"
        variant="secondary"
        loading={busy === "reading"}
        disabled={busy !== null}
        onPress={() => void choose()}
      />
      {picked ? (
        <Muted>
          {formatNumber(picked.rows.length, 0)} linhas válidas
          {picked.skipped ? ` · ${formatNumber(picked.skipped, 0)} ignoradas` : ""}
        </Muted>
      ) : null}
      <SegmentedControl
        value={mode}
        onChange={setMode}
        options={[
          { value: "merge", label: "Mesclar" },
          ...(canReplace ? [{ value: "replace" as const, label: "Substituir tudo" }] : []),
        ]}
      />
      {busy === "sending" && picked ? (
        <>
          <ProgressBar value={(done / picked.rows.length) * 100} />
          <Muted>
            {formatNumber(done, 0)} de {formatNumber(picked.rows.length, 0)} linhas. Mantenha o app aberto.
          </Muted>
        </>
      ) : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {summary ? (
        <Banner
          tone="success"
          message={`Importação concluída: ${formatNumber(summary.inserted, 0)} novos, ${formatNumber(summary.updated, 0)} atualizados${
            summary.mode === "replace" ? `, ${formatNumber(summary.removed, 0)} anteriores removidos` : ""
          }. Total: ${formatNumber(summary.total, 0)}.`}
        />
      ) : null}
      <Button
        title="Importar"
        icon="cloud-upload-outline"
        loading={busy === "sending"}
        disabled={!picked || busy !== null}
        onPress={start}
      />
    </Card>
  )
}

function ExportCard({ kind }: { kind: RmFileKind }) {
  const config = KINDS[kind]
  const [values, setValues] = useState<Record<string, string>>({})
  const [format, setFormat] = useState<"csv" | "xlsx">("xlsx")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    setBusy(true)
    setError(null)
    try {
      await shareDownload(
        authorizedUrl(`/stream/totvs-${kind}/export`, { format, ...values }),
        `${config.fileName}-${todayYmd()}.${format}`
      )
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <SectionTitle>Exportar</SectionTitle>
      {config.filters.map((filter) => (
        <TableFilter
          key={filter.key}
          rpc={config.tables}
          label={filter.label}
          value={values[filter.key] ?? ""}
          onChange={(value) => setValues((v) => ({ ...v, [filter.key]: value }))}
        />
      ))}
      <SegmentedControl
        value={format}
        onChange={setFormat}
        options={[
          { value: "xlsx", label: "Excel" },
          { value: "csv", label: "CSV" },
        ]}
      />
      {error ? <Banner tone="error" message={error} /> : null}
      <Button title="Baixar" icon="download-outline" loading={busy} onPress={() => void download()} />
    </Card>
  )
}

function TableFilter({
  rpc,
  label,
  value,
  onChange,
}: {
  rpc: string
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const [search, setSearch] = useState("")
  const [term, setTerm] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search), 350)
    return () => clearTimeout(timer)
  }, [search])
  const loaded = useOptions({ rpc, search: true }, undefined, term)
  const options =
    value && !loaded.options.some((o) => o.id === value)
      ? [{ id: value, name: value }, ...loaded.options]
      : loaded.options
  return (
    <PickerField
      label={label}
      placeholder="Todas"
      clearable
      options={options}
      value={value ? [value] : []}
      onChange={(ids) => onChange(ids[0] ?? "")}
      onSearch={setSearch}
    />
  )
}
