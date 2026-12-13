/** A saved generation reopened from the client history (components/rubeus-history/generation-view). */
import { useQuery } from "@tanstack/react-query"
import { Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Banner, Button, Card, ErrorState, Muted, Row, Screen, SectionTitle, SkeletonList } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { shareBase64, shareText } from "@/lib/files"
import { CheckList, type Check } from "@/modules/rubeus/checks"
import { CompareResultView, type CompareData } from "@/modules/rubeus/compare-result"
import { DocActions } from "@/modules/rubeus/doc-actions"
import { DocsResult } from "@/modules/rubeus/docs-screen"
import { HitList } from "@/modules/rubeus/hits"
import type { Hit } from "@/modules/rubeus/search"
import { spacing } from "@/theme/theme"

type Generation = {
  id: string
  tool: string
  title: string
  createdAt: string
  userName: string | null
  result: Record<string, unknown>
}

export default function GenerationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const query = useQuery({
    queryKey: ["rubeus-generation", id],
    queryFn: () => rpcWithTimeout<{ generation: Generation }>(120_000, "rubeus.generation", id),
    gcTime: 0,
  })

  if (query.isPending) {
    return (
      <Screen>
        <SkeletonList count={4} />
      </Screen>
    )
  }
  if (!query.data) {
    return (
      <Screen>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Screen>
    )
  }
  const g = query.data.generation
  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Geração salva" }} />
      <SectionTitle>{g.title}</SectionTitle>
      <Muted>
        {formatDateTime(g.createdAt)}
        {g.userName ? ` · ${g.userName}` : ""}
      </Muted>
      <GenerationResult generation={g} />
    </Screen>
  )
}

function GenerationResult({ generation }: { generation: Generation }) {
  const { tool, title, result } = generation
  const data = result as any

  if (tool === "DOCS" || tool === "LOGIC_DOCS") {
    const view =
      data.mode === "portal"
        ? { mode: "portal" as const, overviews: data.overviews ?? (data.overview ? [data.overview] : []), processDocs: data.processDocs ?? [] }
        : { mode: "processo" as const, model: data.model, warnings: data.warnings ?? [] }
    return <DocsResult tool={tool} result={view} style={data.style} options={data.options} />
  }
  if (tool === "SQL_DOCS") {
    return (
      <Card>
        <SectionTitle>{data.doc?.entries?.length ?? 0} consulta(s)</SectionTitle>
        <DocActions kind="sql" input={() => ({ sql: data.doc, style: data.style, sqlOptions: data.options })} />
      </Card>
    )
  }
  if (tool === "COMPARE") {
    return (
      <>
        {data.warnings?.length ? <Banner tone="warning" message={data.warnings.join("\n")} /> : null}
        <CompareResultView result={data.result as CompareData} id={Date.parse(generation.createdAt)} />
      </>
    )
  }
  if (tool === "FIELD_SEARCH") return <HitList hits={(data.hits ?? []) as Hit[]} term={title} />
  if (tool === "LOG_ANALYSIS") return <SavedLogs title={title} logs={data.logs ?? []} />
  if (tool === "FORM_TESTS") {
    return <CheckList title={title} checks={[...((data.checks ?? []) as Check[]), ...((data.automationChecks ?? []) as Check[])]} />
  }
  return <Banner tone="warning" message="Este tipo de geração abre apenas no sistema web." />
}

type SavedLog = {
  id: number
  description: string | null
  created_at: string
  categories_title: string | null
  log_type_id: number | null
}

function SavedLogs({ title, logs }: { title: string; logs: SavedLog[] }) {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [shown, setShown] = useState(30)

  const exportAs = async (format: "xlsx" | "csv") => {
    setBusy(format)
    try {
      const keys = ["id", "tipo", "created_at", "categoria", "descricao", "portal", "processo", "pessoa", "duracao"]
      const file = await rpcWithTimeout<{ name: string; text?: string; base64?: string }>(180_000, "rubeus.logs.export", {
        format,
        rows: logs,
        keys,
        subtitle: title,
      })
      if (file.base64) await shareBase64(file.base64, file.name)
      else await shareText(file.text ?? "", file.name)
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Card>
        <SectionTitle>{logs.length} log(s)</SectionTitle>
        <Row gap={spacing.sm}>
          <Button title=".xlsx" variant="secondary" compact loading={busy === "xlsx"} disabled={!!busy || !logs.length} onPress={() => void exportAs("xlsx")} />
          <Button title=".csv" variant="secondary" compact loading={busy === "csv"} disabled={!!busy || !logs.length} onPress={() => void exportAs("csv")} />
        </Row>
      </Card>
      {logs.slice(0, shown).map((log) => (
        <Card key={log.id}>
          <SectionTitle>{log.description || "Sem descrição"}</SectionTitle>
          <Muted>
            {[log.log_type_id === 1 ? "Erro" : "Info", formatDateTime(log.created_at), log.categories_title, `ID ${log.id}`]
              .filter(Boolean)
              .join(" · ")}
          </Muted>
        </Card>
      ))}
      {logs.length > shown ? <Button title="Mostrar mais" variant="ghost" onPress={() => setShown((n) => n + 30)} /> : null}
    </>
  )
}
