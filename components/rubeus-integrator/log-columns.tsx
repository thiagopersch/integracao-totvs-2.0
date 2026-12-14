"use client"

import type { ColumnDef } from "@tanstack/react-table"
import { TruncatedText } from "@/components/shared/truncated-text"
import { formatCreatedAt, methodLabel, payloadPreview } from "@/lib/rubeus-integrator/format"
import type { IntegratorLogRow } from "@/lib/rubeus-integrator/types"

function payloadColumn(key: "request" | "response", header: string): ColumnDef<IntegratorLogRow> {
  return {
    id: key,
    accessorFn: (r) => payloadPreview(r[key]),
    header,
    // The payloads take whatever width the screen leaves after the other columns.
    meta: { fill: true, minWidth: 260, exportValue: (r: IntegratorLogRow) => r[key] ?? "" },
    cell: ({ row }) => <TruncatedText text={payloadPreview(row.original[key])} className="max-w-full" />,
  }
}

export const integratorLogColumns: ColumnDef<IntegratorLogRow>[] = [
  { accessorKey: "id", header: "ID", meta: { width: 120 } },
  { accessorKey: "sentence", header: "SQL", meta: { width: 170 } },
  {
    id: "method",
    accessorFn: (r) => methodLabel(r.uri),
    header: "Método",
    meta: { width: 240, exportValue: (r: IntegratorLogRow) => methodLabel(r.uri) },
  },
  {
    accessorKey: "created_at",
    header: "Data",
    meta: { width: 190, exportValue: (r: IntegratorLogRow) => formatCreatedAt(r.created_at) },
    cell: ({ row }) => formatCreatedAt(row.original.created_at),
  },
  payloadColumn("request", "Request"),
  payloadColumn("response", "Response"),
]
