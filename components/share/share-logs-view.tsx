"use client"

import { useMemo, useState } from "react"
import { buildLogColumns } from "@/components/rubeus-logs/log-columns"
import { LogDetailDialog } from "@/components/rubeus-logs/log-detail-dialog"
import { EMPTY, FilterFields, matches, type Filters } from "@/components/rubeus-logs/log-filters"
import { DataTable } from "@/components/shared/data-table"
import type { RubeusLogDetail, RubeusLogRow } from "@/lib/rubeus-logs/types"

/**
 * Read-only logs of a share link: the client's saved Rubeus logs, filtered in the browser like the
 * internal screen. Row details are fetched one at a time from the link's own route.
 */
export function ShareLogsView({
  publicId,
  rows,
  categories,
  total,
}: {
  publicId: string
  rows: RubeusLogRow[]
  categories: { id: string; title: string; count: number }[]
  total: number
}) {
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [selected, setSelected] = useState<RubeusLogRow | null>(null)
  const columns = useMemo(() => buildLogColumns(""), [])
  const visible = useMemo(() => rows.filter((row) => matches(filters, row)), [rows, filters])
  const categoryItems = useMemo(() => categories.map((c) => ({ value: c.id, label: `${c.title} (${c.count})` })), [categories])

  async function loadDetail(row: RubeusLogRow): Promise<RubeusLogDetail | null> {
    const response = await fetch(`/api/share/${publicId}/logs/${row.id}`, { cache: "no-store" })
    if (!response.ok) throw new Error(response.status === 401 ? "Sua sessão expirou. Abra o link novamente." : "Não foi possível carregar o detalhe.")
    const body = (await response.json()) as { detail: RubeusLogDetail | null }
    return body.detail
  }

  return (
    <div className="space-y-3">
      {total > rows.length && (
        <p className="text-sm text-muted-foreground">
          Exibindo os {rows.length} logs mais recentes de {total}.
        </p>
      )}
      <DataTable
        columns={columns}
        data={visible}
        searchPlaceholder="Filtrar logs..."
        pageSize={25}
        filterPanel={<FilterFields value={filters} onChange={setFilters} categories={categoryItems} />}
        onRowClick={setSelected}
        emptyMessage="Nenhum log salvo para este cliente."
      />
      <LogDetailDialog
        row={selected}
        credentials={null}
        loadDetail={loadDetail}
        allowFileDownload={false}
        onOpenChange={(open) => !open && setSelected(null)}
      />
    </div>
  )
}
