"use client"

import { useMemo, useState } from "react"
import dynamic from "next/dynamic"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react"
import { CodeEditor } from "@/components/shared/code-editor"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cellText, jsonToXmlText, sortRows, toTable } from "@/lib/rubeus-crm/response-views"

// xyflow + elkjs only load when somebody opens the graph tab.
const ResponseGraph = dynamic(() => import("./response-graph").then((m) => m.ResponseGraph), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full" />,
})

type ViewTab = "json" | "xml" | "table" | "graph"
const TAB_KEY = "crm-requests:view"
const PAGE_SIZE = 100
const EDITOR_HEIGHT = "30rem"

function savedTab(): ViewTab {
  try {
    const value = window.localStorage.getItem(TAB_KEY)
    return value === "xml" || value === "table" || value === "graph" ? value : "json"
  } catch {
    return "json"
  }
}

interface Props {
  /** The (redacted) JSON text of the answer. */
  text: string
  /** Distinguishes one run from the next: resets the editors and the table state. */
  runKey: number
  truncated?: boolean
}

/** The same response in four views: JSON, XML, Tabela and Grafo (JSON Crack style). */
export function ResponseViewer({ text, runKey, truncated }: Props) {
  const [tab, setTab] = useState<ViewTab>(savedTab)
  const parsed = useMemo<{ ok: true; data: unknown } | { ok: false }>(() => {
    try {
      return { ok: true, data: JSON.parse(text) }
    } catch {
      return { ok: false }
    }
  }, [text])
  const xml = useMemo(() => (parsed.ok && tab === "xml" ? jsonToXmlText(parsed.data) : ""), [parsed, tab])

  function changeTab(next: ViewTab) {
    setTab(next)
    try {
      window.localStorage.setItem(TAB_KEY, next)
    } catch {
      // private mode: the choice just isn't remembered
    }
  }

  const unavailable = (
    <p className="rounded-md border p-4 text-sm text-muted-foreground">
      {truncated
        ? "A resposta foi cortada e o JSON ficou incompleto, então esta visualização não está disponível. Use a aba JSON."
        : "A resposta não é um JSON válido; só a aba JSON está disponível."}
    </p>
  )

  return (
    <Tabs value={tab} onValueChange={(v: ViewTab) => changeTab(v)} className="min-w-0">
      <TabsList>
        <TabsTrigger value="json">JSON</TabsTrigger>
        <TabsTrigger value="xml">XML</TabsTrigger>
        <TabsTrigger value="table">Tabela</TabsTrigger>
        <TabsTrigger value="graph">Grafo</TabsTrigger>
      </TabsList>
      <TabsContent value="json">
        <CodeEditor value={text} language="json" readOnly resetKey={`json-${runKey}`} minHeight={EDITOR_HEIGHT} />
      </TabsContent>
      <TabsContent value="xml">
        {parsed.ok ? (
          <CodeEditor value={xml} language="xml" readOnly resetKey={`xml-${runKey}`} minHeight={EDITOR_HEIGHT} />
        ) : (
          unavailable
        )}
      </TabsContent>
      <TabsContent value="table">
        {parsed.ok ? <ResponseTable key={runKey} data={parsed.data} /> : unavailable}
      </TabsContent>
      <TabsContent value="graph">
        <div style={{ height: EDITOR_HEIGHT }}>{parsed.ok ? <ResponseGraph data={parsed.data} /> : unavailable}</div>
      </TabsContent>
    </Tabs>
  )
}

function ResponseTable({ data }: { data: unknown }) {
  const view = useMemo(() => toTable(data), [data])
  const [sort, setSort] = useState<{ column: string; direction: "asc" | "desc" } | null>(null)
  const [page, setPage] = useState(0)
  const rows = useMemo(
    () => (view && sort ? sortRows(view.rows, sort.column, sort.direction) : (view?.rows ?? [])),
    [view, sort]
  )

  if (!view)
    return (
      <p className="rounded-md border p-4 text-sm text-muted-foreground">Nada para mostrar em tabela nesta resposta.</p>
    )
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const slice = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)

  function toggle(column: string) {
    setPage(0)
    setSort((s) =>
      s?.column !== column ? { column, direction: "asc" } : s.direction === "asc" ? { column, direction: "desc" } : null
    )
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {view.path ? `Lista "${view.path}" · ` : ""}
        {rows.length} {rows.length === 1 ? "linha" : "linhas"}
      </p>
      <div className="max-h-[30rem] overflow-auto rounded-lg border">
        <Table>
          <TableHeader className="sticky top-0 z-1 bg-card">
            <TableRow>
              {view.columns.map((column) => (
                <TableHead key={column} className="whitespace-nowrap">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-medium"
                    onClick={() => toggle(column)}
                  >
                    {column}
                    {sort?.column === column &&
                      (sort.direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {slice.map((row, index) => (
              <TableRow key={current * PAGE_SIZE + index}>
                {view.columns.map((column) => (
                  <TableCell key={column} className="max-w-72 truncate font-mono text-xs" title={cellText(row[column])}>
                    {cellText(row[column])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            aria-label="Página anterior"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span>
            {current + 1} / {pages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
            aria-label="Próxima página"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  )
}
