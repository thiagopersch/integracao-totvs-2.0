"use client"

import type { ColumnDef } from "@tanstack/react-table"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Badge } from "@/components/ui/badge"
import { TruncatedText } from "@/components/shared/truncated-text"
import { dash, durationSeconds, formatDurationSeconds, formatLogDate, isErrorLog, logTypeLabel } from "@/lib/rubeus-logs/format"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"

/**
 * Columns of the Rubeus log tables (Análise de logs and the client's stored logs). `extra` columns
 * (e.g. the "Cadastro" status) are appended at the end.
 */
export function buildLogColumns(portalFallback: string, extra: ColumnDef<RubeusLogRow>[] = []): ColumnDef<RubeusLogRow>[] {
  return [
    { accessorKey: "id", header: "ID", meta: { width: 110 } },
    {
      id: "tipo",
      accessorFn: (r) => logTypeLabel(r.log_type_id),
      header: "Tipo",
      meta: { width: 90, exportValue: (r: RubeusLogRow) => logTypeLabel(r.log_type_id) },
      cell: ({ row }) => <Badge variant={isErrorLog(row.original.log_type_id) ? "destructive" : "secondary"}>{logTypeLabel(row.original.log_type_id)}</Badge>,
    },
    {
      accessorKey: "created_at",
      header: "Criado em",
      meta: { width: 170, exportValue: (r: RubeusLogRow) => formatLogDate(r.created_at) },
      cell: ({ row }) => formatLogDate(row.original.created_at),
    },
    {
      accessorKey: "categories_title",
      header: "Categoria",
      meta: { minWidth: 180, exportValue: (r: RubeusLogRow) => dash(r.categories_title) },
      cell: ({ row }) => dash(row.original.categories_title),
    },
    {
      accessorKey: "description",
      header: "Descrição",
      meta: { minWidth: 200, exportValue: (r: RubeusLogRow) => dash(r.description) },
      cell: ({ row }) => <TruncatedText text={dash(row.original.description)} className="max-w-[480px]" />,
    },
    {
      id: "portal",
      accessorFn: (r) => r.portal_title || portalFallback,
      header: "Portal",
      meta: { minWidth: 180, exportValue: (r: RubeusLogRow) => dash(r.portal_title || portalFallback) },
      cell: ({ row }) => dash(row.original.portal_title || portalFallback),
    },
    {
      accessorKey: "selective_process_title",
      header: "Processo seletivo",
      meta: { minWidth: 200, exportValue: (r: RubeusLogRow) => dash(r.selective_process_title) },
      cell: ({ row }) =>
        row.original.selective_process_title ? (
          <WithTooltip label={row.original.selective_process_id ? `ID ${row.original.selective_process_id}` : undefined}>
            <span>{row.original.selective_process_title}</span>
          </WithTooltip>
        ) : (
          "-"
        ),
    },
    {
      accessorKey: "person_name",
      header: "Pessoa",
      meta: { minWidth: 180, exportValue: (r: RubeusLogRow) => dash(r.person_name) },
      cell: ({ row }) => dash(row.original.person_name),
    },
    {
      id: "duracao",
      accessorFn: (r) => durationSeconds(r.duration) ?? -1,
      header: "Duração",
      meta: { width: 140, align: "right", exportValue: (r: RubeusLogRow) => durationSeconds(r.duration) ?? "-" },
      cell: ({ row }) => formatDurationSeconds(row.original.duration),
    },
    ...extra,
  ]
}
