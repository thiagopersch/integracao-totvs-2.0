"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Eraser, Loader2 } from "lucide-react"
import { countStoredLogs, deleteStoredLogs, getStoredLogDetails, listStoredLogs } from "@/actions/rubeus-log-store"
import { buildLogColumns } from "@/components/rubeus-logs/log-columns"
import { LogDetailDialog } from "@/components/rubeus-logs/log-detail-dialog"
import { EMPTY, FilterFields, matches, toStoreFilter, type Filters } from "@/components/rubeus-logs/log-filters"
import { ColorBadge } from "@/components/shared/color-badge"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { StoredLog } from "@/lib/rubeus-logs/stored"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import { toast } from "@/lib/toast"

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
  const columns = useMemo(() => buildLogColumns(""), [])
  const categoryItems = useMemo(() => categories.map((c) => ({ value: c.id, label: `${c.title} (${c.count})` })), [categories])

  // The saved content is encrypted: loaded only for the log being opened.
  async function loadDetail(row: RubeusLogRow) {
    const res = await getStoredLogDetails({ clientId: client.id, crmKey: logs?.find((l) => l.row === row)?.crmKey, ids: [row.id] })
    if (!res.success) throw new Error(res.error)
    return res.details[0] ?? null
  }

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

      <LogDetailDialog row={selected} credentials={null} loadDetail={loadDetail} onOpenChange={(open) => !open && setSelected(null)} />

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
