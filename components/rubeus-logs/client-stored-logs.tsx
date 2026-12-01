"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Eraser, Loader2 } from "lucide-react"
import { countStoredLogs, deleteStoredLogs, listStoredLogs } from "@/actions/rubeus-log-store"
import { buildLogColumns } from "@/components/rubeus-logs/log-columns"
import { LogDetailDialog } from "@/components/rubeus-logs/log-detail-dialog"
import { ColorBadge } from "@/components/shared/color-badge"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MultiSelect } from "@/components/ui/multi-select"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { isErrorLog } from "@/lib/rubeus-logs/format"
import type { StoredLog, StoredLogFilter } from "@/lib/rubeus-logs/stored"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import { toast } from "@/lib/toast"

const MAX_DURATION_S = 60

/** Categoria / Tipo / Erro / Duração — same criteria for viewing and for cleaning up. */
type Filters = { categories: string[]; type: "" | "error" | "info"; text: string; duration: [number, number] }
const EMPTY: Filters = { categories: [], type: "", text: "", duration: [0, MAX_DURATION_S] }

function toStoreFilter(f: Filters): StoredLogFilter {
  return {
    categoriesIds: f.categories.length ? f.categories : undefined,
    type: f.type || undefined,
    text: f.text.trim() || undefined,
    minDurationMs: f.duration[0] > 0 ? f.duration[0] * 1000 : undefined,
    maxDurationMs: f.duration[1] < MAX_DURATION_S ? f.duration[1] * 1000 : undefined,
  }
}

function matches(f: Filters, r: RubeusLogRow) {
  const text = f.text.trim().toLowerCase()
  const sec = (r.duration ?? 0) / 1000
  return (
    (!f.categories.length || (!!r.categories_id && f.categories.includes(r.categories_id))) &&
    (!f.type || (f.type === "error" ? isErrorLog(r.log_type_id) : !isErrorLog(r.log_type_id))) &&
    (!text || [r.description, r.categories_title, r.person_name].some((v) => v?.toLowerCase().includes(text))) &&
    sec >= f.duration[0] &&
    (f.duration[1] >= MAX_DURATION_S || sec <= f.duration[1])
  )
}

function FilterFields({ value, onChange, categories }: { value: Filters; onChange: (f: Filters) => void; categories: { value: string; label: string }[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field>
        <FieldLabel>Categorias</FieldLabel>
        <MultiSelect items={categories} value={value.categories} onValueChange={(categoriesIds) => onChange({ ...value, categories: categoriesIds })} placeholder="Todas" />
      </Field>
      <Field>
        <FieldLabel>Tipo</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "error", label: "Erro" },
            { value: "info", label: "Info" },
          ]}
          value={value.type || "all"}
          onValueChange={(v) => onChange({ ...value, type: v === "error" || v === "info" ? v : "" })}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="error">Erro</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Erro (texto na descrição, categoria ou pessoa)</FieldLabel>
        <Input value={value.text} onChange={(e) => onChange({ ...value, text: e.target.value })} placeholder="Ex: timeout, CPF inválido..." />
      </Field>
      <Field>
        <FieldLabel>
          Duração: {value.duration[0]}s – {value.duration[1] >= MAX_DURATION_S ? `${MAX_DURATION_S}s+` : `${value.duration[1]}s`}
        </FieldLabel>
        <div className="px-2">
          <Slider
            min={0}
            max={MAX_DURATION_S}
            value={value.duration}
            onValueChange={(v: number[]) => onChange({ ...value, duration: [v[0], v[1]] })}
            valueLabelFormat={(v) => `${v}s`}
            aria-label="Duração em segundos"
          />
        </div>
      </Field>
    </div>
  )
}

/**
 * Clientes › Logs do Inscrições e matrículas: logs saved by "Análise de logs" for this client, with
 * the same table/detail dialog/exports, and a filtered cleanup (hard delete).
 */
export function ClientStoredLogs({ client, canClear }: { client: { id: string; name: string; color: string }; canClear: boolean }) {
  const [logs, setLogs] = useState<StoredLog[] | null>(null)
  const [categories, setCategories] = useState<{ id: string; title: string; count: number }[]>([])
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [selected, setSelected] = useState<RubeusLogRow | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearFilters, setClearFilters] = useState<Filters>(EMPTY)
  const [clearCount, setClearCount] = useState<number | null>(null)
  const [clearing, setClearing] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const fetchLogs = useCallback(async () => {
    const res = await listStoredLogs({ clientId: client.id })
    if (!res.success) return void toast.error(res.error)
    setLogs(res.logs)
    setCategories(res.categories)
  }, [client.id])

  async function reload() {
    setRefreshing(true)
    await fetchLogs()
    setRefreshing(false)
  }

  useEffect(() => {
    // Initial load: the table shows its skeleton until `logs` arrives (setState happens after await).
    let alive = true
    listStoredLogs({ clientId: client.id })
      .then((res) => {
        if (!alive) return
        if (!res.success) {
          setLogs([])
          return void toast.error(res.error)
        }
        setLogs(res.logs)
        setCategories(res.categories)
      })
      .catch((e: Error) => {
        if (!alive) return
        setLogs([])
        toast.error(e.message || "Falha ao carregar os logs")
      })
    return () => {
      alive = false
    }
  }, [client.id])

  // Preview of how many logs the cleanup will delete, refreshed as its filters change.
  useEffect(() => {
    if (!clearOpen) return
    let alive = true
    const t = setTimeout(() => {
      void countStoredLogs({ clientId: client.id, filter: toStoreFilter(clearFilters) }).then((res) => alive && setClearCount(res.success ? res.count : null))
    }, 300)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [clearOpen, clearFilters, client.id])

  const rows = useMemo(() => (logs ?? []).map((l) => l.row).filter((r) => matches(filters, r)), [logs, filters])
  const details = useMemo(() => new Map((logs ?? []).flatMap((l) => (l.detail ? [[l.row.id, l.detail] as const] : []))), [logs])
  const columns = useMemo(() => buildLogColumns(""), [])
  const categoryItems = useMemo(() => categories.map((c) => ({ value: c.id, label: `${c.title} (${c.count})` })), [categories])

  async function confirmClear() {
    setClearing(true)
    const res = await deleteStoredLogs({ clientId: client.id, filter: toStoreFilter(clearFilters) })
    setClearing(false)
    if (!res.success) return void toast.error(res.error)
    toast.success(`${res.count} log(s) excluído(s) do cliente`)
    setClearOpen(false)
    void reload()
  }

  const filtered = JSON.stringify(clearFilters) !== JSON.stringify(EMPTY)

  return (
    <div>
      <PageHeader title="Logs do Inscrições e matrículas" description="Logs do Rubeus salvos pela Análise de logs para este cliente.">
        <ColorBadge label={client.name} color={client.color} solid />
        {canClear && (
          <Button
            variant="outline"
            className="text-destructive"
            onClick={() => {
              setClearFilters(filters)
              setClearCount(null)
              setClearOpen(true)
            }}
          >
            <Eraser className="size-4" /> Limpar logs
          </Button>
        )}
        <Button variant="outline" nativeButton={false} render={<Link href="/registry/clients" />}>
          <ArrowLeft className="size-4" /> Clientes
        </Button>
      </PageHeader>

      <DataTable
        columns={columns}
        data={rows}
        loading={logs === null}
        refreshing={refreshing && logs !== null}
        searchPlaceholder="Filtrar logs..."
        pageSize={25}
        filterPanel={<FilterFields value={filters} onChange={setFilters} categories={categoryItems} />}
        onRowClick={setSelected}
        emptyMessage="Nenhum log salvo para este cliente."
      />

      <LogDetailDialog row={selected} credentials={null} storedDetail={selected ? (details.get(selected.id) ?? null) : null} onOpenChange={(open) => !open && setSelected(null)} />

      <Dialog open={clearOpen} onOpenChange={(o) => !clearing && setClearOpen(o)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Limpar logs do cliente</DialogTitle>
            <DialogDescription>
              Exclui definitivamente do banco os logs salvos de {client.name} que atendem aos filtros abaixo. Sem filtros, todos os logs do cliente são excluídos.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <FilterFields value={clearFilters} onChange={setClearFilters} categories={categoryItems} />
            <p className="text-sm">
              {clearCount === null ? (
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Contando logs...
                </span>
              ) : (
                <>
                  <strong>{clearCount}</strong> log(s) {filtered ? "atendem aos filtros e" : "do cliente"} serão excluídos. Essa ação não pode ser desfeita.
                </>
              )}
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClearOpen(false)} disabled={clearing}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={() => void confirmClear()} disabled={clearing || !clearCount}>
              {clearing ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />} Excluir {clearCount ?? ""} log(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
