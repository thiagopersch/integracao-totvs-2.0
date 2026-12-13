/** Documentar consultas (web rubeus/sql-docs): SQL from files, pasted or from the registered sentences. */
import { Stack } from "expo-router"
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { CodeField } from "@/components/code-field"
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
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { pickFile } from "@/lib/files"
import { useRubeusClients } from "@/modules/rubeus/connection"
import { DocActions } from "@/modules/rubeus/doc-actions"
import { DEFAULT_STYLE, saveGeneration } from "@/modules/rubeus/history"
import { spacing } from "@/theme/theme"

type Entry = { id: string; title: string; summary: string; rules: string[] } & Record<string, unknown>
type Query = {
  id: string
  source: "upload" | "paste" | "sentence"
  code: string
  title: string
  sql: string
  status: "idle" | "analyzing" | "done" | "error"
  rulesText: string
  entry?: Entry
  error?: string
}
type PageData = { sentences: { id: string; code: string; name: string; category: string | null }[]; dictionaryRows: number }

const DEFAULT_TITLE = "Documentação técnica: Mapeamento de consultas"
const DEFAULT_SUBTITLE = "Sentenças SQL | Integração TOTVS"

let sequence = 0
const newQuery = (source: Query["source"], patch: Partial<Query> = {}): Query => ({
  id: `q${Date.now()}-${++sequence}`,
  source,
  code: "",
  title: "",
  sql: "",
  status: "idle",
  rulesText: "",
  ...patch,
})

export default function SqlDocsScreen() {
  const toast = useToast()
  const { can } = useSession()
  const page = useRpc<PageData>("rubeus.sqlDocs.page")
  const clients = useRubeusClients()
  const [clientId, setClientId] = useState("")
  const [title, setTitle] = useState(DEFAULT_TITLE)
  const [subtitle, setSubtitle] = useState(DEFAULT_SUBTITLE)
  const [items, setItems] = useState<Query[]>([])
  const [options, setOptions] = useState({
    includeTables: false,
    includeSql: false,
    includeSummary: false,
    estiloCodigo: "claro" as "claro" | "escuro",
  })
  const [running, setRunning] = useState(false)
  const [reading, setReading] = useState(false)

  const patch = (id: string, change: Partial<Query>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...change } : i)))

  const entriesOf = (list: Query[]) =>
    list
      .filter((i) => i.status === "done" && i.entry)
      .map((i) => ({
        ...i.entry!,
        code: i.code.trim(),
        title: i.title.trim() || i.entry!.title,
        sql: i.sql,
        rules: i.rulesText
          .split("\n")
          .map((r) => r.replace(/^\s*[-•*]\s*/, "").trim())
          .filter(Boolean),
      }))
  const entries = entriesOf(items)
  const doc = { title: title.trim() || DEFAULT_TITLE, subtitle: subtitle.trim(), entries }

  const addFile = async () => {
    setReading(true)
    try {
      const file = await pickFile()
      if (!file) return
      const res = await rpcWithTimeout<{ queries: { code: string; title: string; sql: string }[] }>(
        60_000,
        "rubeus.sqlDocs.readFile",
        file.name,
        file.base64
      )
      setItems((list) => [...list, ...res.queries.map((q) => newQuery("upload", q))])
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setReading(false)
    }
  }

  const addSentence = async (id: string) => {
    setReading(true)
    try {
      const res = await rpcWithTimeout<{ code: string; name: string; content: string }>(60_000, "rubeus.sqlDocs.sentence", id)
      setItems((list) => [...list, newQuery("sentence", { code: res.code, title: res.name, sql: res.content })])
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setReading(false)
    }
  }

  const analyze = async () => {
    const withSql = items.filter((i) => i.sql.trim())
    if (!withSql.length) return toast("Informe o SQL de pelo menos uma consulta", "error")
    const pending = withSql.filter((i) => i.status !== "done")
    const targets = pending.length ? pending : withSql
    setRunning(true)
    let list = items
    const update = (id: string, change: Partial<Query>) => {
      list = list.map((i) => (i.id === id ? { ...i, ...change } : i))
      setItems(list)
    }
    for (const item of targets) {
      update(item.id, { status: "analyzing", error: undefined })
      try {
        const res = await rpcWithTimeout<{ entry: Entry }>(300_000, "rubeus.sqlDocs.analyze", {
          id: item.id,
          code: item.code,
          title: item.title,
          sql: item.sql,
        })
        update(item.id, {
          status: "done",
          entry: res.entry,
          title: item.title.trim() || res.entry.title,
          rulesText: res.entry.rules.join("\n"),
        })
      } catch (e) {
        update(item.id, { status: "error", error: errorMessage(e) })
      }
    }
    setRunning(false)
    const done = entriesOf(list)
    if (done.length) {
      const saved = { title: title.trim() || DEFAULT_TITLE, subtitle: subtitle.trim(), entries: done }
      void saveGeneration({
        clientId,
        tool: "SQL_DOCS",
        title: `${saved.title} (${done.length} consulta${done.length === 1 ? "" : "s"})`,
        params: { title: saved.title, subtitle: saved.subtitle },
        result: { doc: saved, style: DEFAULT_STYLE, options },
      }).catch((e) => toast(`Não foi salvo no histórico: ${errorMessage(e)}`, "error"))
    }
  }

  if (page.isPending) {
    return (
      <Screen>
        <SkeletonList />
      </Screen>
    )
  }

  const sentences = page.data?.sentences ?? []
  const busy = running || reading

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Documentar consultas" }} />
      {page.isError ? <Banner tone="error" message={errorMessage(page.error)} /> : null}
      {page.data && page.data.dictionaryRows === 0 ? (
        <Banner
          tone="warning"
          message="O dicionário de dados TOTVS ainda não foi importado: a análise funciona, mas sem as descrições oficiais das tabelas e campos."
        />
      ) : null}

      <Card>
        <SectionTitle>Documento</SectionTitle>
        <PickerField
          label="Cliente"
          required
          options={(clients.data ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
          value={clientId ? [clientId] : []}
          onChange={(ids) => setClientId(ids[0] ?? "")}
        />
        <TextField label="Título do documento" value={title} onChangeText={setTitle} />
        <TextField label="Subtítulo" value={subtitle} onChangeText={setSubtitle} />
        <SwitchRow label="Incluir resumo de cada consulta" value={options.includeSummary} onChange={(v) => setOptions((o) => ({ ...o, includeSummary: v }))} />
        <SwitchRow label="Incluir parâmetros, tabelas e campos utilizados" value={options.includeTables} onChange={(v) => setOptions((o) => ({ ...o, includeTables: v }))} />
        <SwitchRow label="Incluir a sentença SQL" value={options.includeSql} onChange={(v) => setOptions((o) => ({ ...o, includeSql: v }))} />
        {options.includeSql ? (
          <SwitchRow
            label="SQL em fundo escuro"
            value={options.estiloCodigo === "escuro"}
            onChange={(v) => setOptions((o) => ({ ...o, estiloCodigo: v ? "escuro" : "claro" }))}
          />
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Consultas</SectionTitle>
        <Muted>Anexe arquivos .sql ou .TotvsSQL, cole o SQL ou escolha sentenças cadastradas.</Muted>
        <Row wrap gap={spacing.sm}>
          <Button title="Anexar arquivo" icon="attach-outline" variant="secondary" compact loading={reading} disabled={busy} onPress={() => void addFile()} />
          <Button title="Colar SQL" icon="add-outline" variant="secondary" compact disabled={busy} onPress={() => setItems((l) => [...l, newQuery("paste")])} />
        </Row>
        {can("sentences", "read") && sentences.length ? (
          <PickerField
            label="Adicionar sentença cadastrada"
            disabled={busy}
            options={sentences.map((s) => ({ id: s.id, name: `${s.code} - ${s.name}`, subtitle: s.category ?? undefined }))}
            value={[]}
            onChange={(ids) => ids[0] && void addSentence(ids[0])}
          />
        ) : null}
      </Card>

      {items.map((item, index) => (
        <Card key={item.id}>
          <Row wrap gap={spacing.sm}>
            <SectionTitle>Consulta {index + 1}</SectionTitle>
            {item.status === "analyzing" ? <Badge label="Analisando" color="#f59e0b" /> : null}
            {item.status === "done" ? <Badge label="Analisada" color="#22c55e" /> : null}
          </Row>
          <TextField label="Código" value={item.code} onChangeText={(v) => patch(item.id, { code: v })} autoCapitalize="characters" autoCorrect={false} editable={!running} />
          <TextField label="Título" value={item.title} onChangeText={(v) => patch(item.id, { title: v })} editable={!running} />
          <CodeField
            label="SQL"
            language="sql"
            value={item.sql}
            onChange={running ? undefined : (v) => patch(item.id, { sql: v, status: "idle" })}
            readOnly={running}
            minHeight={140}
          />
          {item.status === "done" ? (
            <TextField
              label="Regras (uma por linha)"
              value={item.rulesText}
              onChangeText={(v) => patch(item.id, { rulesText: v })}
              multiline
            />
          ) : null}
          {item.error ? <Banner tone="error" message={item.error} /> : null}
          <Button title="Remover" variant="ghost" compact disabled={running} onPress={() => setItems((l) => l.filter((i) => i.id !== item.id))} />
        </Card>
      ))}

      <Button
        title={entries.length && items.every((i) => !i.sql.trim() || i.status === "done") ? "Analisar novamente" : "Analisar consultas"}
        icon="sparkles-outline"
        loading={running}
        disabled={busy || !clientId || !items.some((i) => i.sql.trim())}
        onPress={() => void analyze()}
      />
      {running ? <Muted>Cada consulta pode levar mais de um minuto. Mantenha o app aberto.</Muted> : null}

      {entries.length ? (
        <Card>
          <SectionTitle>
            Documentação ({entries.length} consulta{entries.length === 1 ? "" : "s"})
          </SectionTitle>
          <DocActions kind="sql" input={() => ({ sql: doc, sqlOptions: options })} />
        </Card>
      ) : null}
    </Screen>
  )
}
