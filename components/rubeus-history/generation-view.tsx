"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { Download, FileSpreadsheet, FileText } from "lucide-react"
import { PortalProcessesCard, PortalProcessesExport } from "@/components/ps-docs/portal-processes-card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { downloadBlob, slugify } from "@/lib/ps-docs/download-utils"
import { hitsToMarkdown, hitsToSheetRows } from "@/lib/ps-docs/field-search-export"
import { extractLogicTrails, extractPortalLogicTrails } from "@/lib/ps-docs/logic-trail"
import { overviewsOf } from "@/lib/rubeus-history/ps-docs-run"
import type { FieldSearchHit } from "@/lib/ps-docs/field-search"
import type { RubeusTool } from "@/lib/rubeus-history/tools"
import type { PsDocsHistoryResult } from "@/lib/rubeus-history/types"
import { buildLogExport, DEFAULT_LOG_EXPORT_KEYS } from "@/lib/rubeus-logs/format"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import type { SqlDocOptions, SqlDocument } from "@/lib/sql-docs/types"
import type { StyleConfig } from "@/lib/ps-docs/types"
import type { CompareResult } from "@/lib/ps-compare/types"
import { exportRowsAsCsv, exportRowsAsXlsx, type ExportValue } from "@/lib/table-export"

const loading = () => <Skeleton className="h-40 w-full" />
// The result screens (and their export libraries) are only downloaded when an entry is opened.
const ProcessDocResult = dynamic(() => import("@/components/ps-docs/process-doc-result").then((m) => m.ProcessDocResult), { loading })
const PortalOverviewPreview = dynamic(() => import("@/components/ps-docs/portal-overview-preview").then((m) => m.PortalOverviewPreview), { loading })
const LogicTrailResult = dynamic(() => import("@/components/ps-docs/logic-trail-result").then((m) => m.LogicTrailResult), { loading })
const SqlDocResult = dynamic(() => import("@/components/sql-docs/sql-doc-result").then((m) => m.SqlDocResult), { loading })
const CompareResultView = dynamic(() => import("@/components/ps-compare/compare-result").then((m) => m.CompareResultView), { loading })

/** Renders a saved generation with the same result component (and downloads) as its tool. */
export function GenerationView({ tool, title, result }: { tool: RubeusTool; title: string; result: unknown }) {
  switch (tool) {
    case "DOCS":
    case "LOGIC_DOCS":
      return <PsDocsView tool={tool} result={result as PsDocsHistoryResult} />
    case "SQL_DOCS": {
      const r = result as { doc: SqlDocument; style: StyleConfig; options: SqlDocOptions }
      return <SqlDocResult doc={r.doc} style={r.style} options={r.options} />
    }
    case "COMPARE":
      return <CompareResultView result={(result as { result: CompareResult }).result} />
    case "FIELD_SEARCH":
      return <FieldSearchView title={title} hits={(result as { hits: FieldSearchHit[] }).hits ?? []} />
    case "LOG_ANALYSIS":
      return <LogsView title={title} logs={(result as { logs: RubeusLogRow[] }).logs ?? []} />
    case "FORM_TESTS":
      return <FormTestsView title={title} result={result as FormTestsResult} />
  }
}

function PsDocsView({ tool, result }: { tool: "DOCS" | "LOGIC_DOCS"; result: PsDocsHistoryResult }) {
  const [processesOpen, setProcessesOpen] = useState(false)
  if (result.mode === "processo") {
    return tool === "DOCS" ? (
      <ProcessDocResult model={result.model} warnings={result.warnings} style={result.style} options={result.options} />
    ) : (
      <LogicTrailResult model={extractLogicTrails(result.model)} warnings={result.warnings} style={result.style} />
    )
  }
  const { processDocs, style, options } = result
  const overviews = overviewsOf(result)
  return (
    <div className="space-y-4">
      {overviews.map((overview) =>
        tool === "DOCS" ? (
          <PortalOverviewPreview key={overview.idPortal} overview={overview} style={style} options={options} />
        ) : (
          <LogicTrailResult
            key={overview.idPortal}
            model={{ tituloPortal: overview.geral.nome, idPs: overview.idPortal, trilhas: extractPortalLogicTrails(overview) }}
            warnings={overview.warnings ?? []}
            style={style}
          />
        )
      )}
      <PortalProcessesCard
        processDocs={processDocs}
        open={processesOpen}
        onToggle={() => setProcessesOpen((o) => !o)}
        controlsId={`history-processes-${tool}`}
        errorFallback="Falha ao gerar este processo."
        toolbar={tool === "DOCS" ? <PortalProcessesExport processDocs={processDocs} portalName={overviews.length === 1 ? overviews[0].geral.nome : undefined} style={style} options={options} /> : undefined}
        renderDoc={(doc, p) =>
          tool === "DOCS" ? (
            <ProcessDocResult model={doc} warnings={p.warnings} style={style} options={options} />
          ) : (
            <LogicTrailResult model={extractLogicTrails(doc)} warnings={p.warnings} style={style} />
          )
        }
      />
    </div>
  )
}

function DownloadBar({ children, summary }: { children: React.ReactNode; summary: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{summary}</span>
      <div className="flex-1" />
      {children}
    </div>
  )
}

function FieldSearchView({ title, hits }: { title: string; hits: FieldSearchHit[] }) {
  const base = `busca-elementos-${slugify(title)}`
  const includePortal = new Set(hits.map((h) => h.portal)).size > 1
  function table() {
    const rows = hitsToSheetRows(hits, { includePortal })
    const headers = rows[0] ? Object.keys(rows[0]) : []
    return { headers, rows: rows.map((r) => headers.map((h) => r[h] as ExportValue)) }
  }
  return (
    <DownloadBar summary={`${hits.length} ocorrência(s)`}>
      <Button type="button" variant="outline" size="sm" onClick={() => void exportRowsAsXlsx(table(), `${base}.xlsx`, { autoWidth: true, autoFilter: true })}>
        <FileSpreadsheet className="h-4 w-4 mr-2" /> Baixar .xlsx
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => downloadBlob(new Blob([hitsToMarkdown(hits, title)], { type: "text/markdown" }), `${base}.md`)}>
        <FileText className="h-4 w-4 mr-2" /> Baixar .md
      </Button>
    </DownloadBar>
  )
}

function LogsView({ title, logs }: { title: string; logs: RubeusLogRow[] }) {
  const base = `logs-${slugify(title)}`
  const table = () => {
    const t = buildLogExport(logs, new Map(), DEFAULT_LOG_EXPORT_KEYS)
    return { headers: t.headers, rows: t.rows as ExportValue[][] }
  }
  return (
    <DownloadBar summary={`${logs.length} log(s)`}>
      <Button type="button" variant="outline" size="sm" onClick={() => void exportRowsAsXlsx(table(), `${base}.xlsx`, { autoWidth: true, autoFilter: true })}>
        <FileSpreadsheet className="h-4 w-4 mr-2" /> Baixar .xlsx
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => exportRowsAsCsv(table(), `${base}.csv`)}>
        <Download className="h-4 w-4 mr-2" /> Baixar .csv
      </Button>
    </DownloadBar>
  )
}

type FormTestCheck = { id: string; label?: string; title?: string; status: string; message?: string; resultReason?: string }
type FormTestsResult = { checks?: FormTestCheck[]; automationChecks?: FormTestCheck[] }

function FormTestsView({ title, result }: { title: string; result: FormTestsResult }) {
  const checks = [...(result.checks ?? []), ...(result.automationChecks ?? [])]
  const label = (c: FormTestCheck) => c.label ?? c.title ?? c.id
  const detail = (c: FormTestCheck) => c.message ?? c.resultReason ?? ""
  const table = () => ({ headers: ["Checagem", "Status", "Detalhe"], rows: checks.map((c) => [label(c), c.status, detail(c)]) })
  const failed = checks.filter((c) => c.status === "failed").length
  return (
    <div className="space-y-3">
      <DownloadBar summary={`${checks.length} checagem(ns) · ${failed} falha(s)`}>
        <Button type="button" variant="outline" size="sm" onClick={() => void exportRowsAsXlsx(table(), `testes-${slugify(title)}.xlsx`, { autoWidth: true })}>
          <FileSpreadsheet className="h-4 w-4 mr-2" /> Baixar .xlsx
        </Button>
      </DownloadBar>
      <ul className="divide-y rounded-lg border text-sm">
        {checks.map((c) => (
          <li key={c.id} className="flex gap-3 px-3 py-2">
            <span className={c.status === "failed" ? "text-destructive" : c.status === "success" ? "text-green-600" : "text-muted-foreground"}>{c.status}</span>
            <span className="min-w-0 flex-1">
              {label(c)}
              {detail(c) && <span className="block text-xs text-muted-foreground">{detail(c)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
