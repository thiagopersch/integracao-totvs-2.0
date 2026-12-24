"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import type { ColumnDef } from "@tanstack/react-table"
import { setAnalystHourGoal } from "@/actions/workload"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
import { Input } from "@/components/ui/input"
import { useHasPermission } from "@/hooks/use-permissions"
import { toast } from "@/lib/toast"

type Row = {
  id: string
  name: string
  team: string | null
  goal: number | null
  demands: number
  minutes: number
  occupancy: number | null
  openTasks: number
  lateTasks: number
  estimatedHours: number
}

const hours = (minutes: number) => `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`

/** Saves on leaving the field, only when the value changed. */
function GoalInput({ row, onSaved }: { row: Row; onSaved: () => void }) {
  const [value, setValue] = useState(String(row.goal ?? ""))

  async function save() {
    if (value === String(row.goal ?? "")) return
    const result = await setAnalystHourGoal(row.id, value)
    if (!result.success) return void toast.error(result.error ?? "Erro ao salvar")
    toast.success("Meta salva")
    onSaved()
  }

  return (
    <Input
      type="number"
      min={0}
      max={744}
      className="w-24"
      aria-label={`Meta de horas de ${row.name}`}
      value={value}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === "Enter") e.currentTarget.blur()
      }}
    />
  )
}

export function WorkloadTable({ month, data }: { month: string; data: Row[] }) {
  const router = useRouter()
  const canEdit = useHasPermission("analysts", "update")
  const [isPending, startTransition] = useTransition()

  const columns: ColumnDef<Row>[] = [
    { accessorKey: "name", header: "Analista" },
    { accessorKey: "team", header: "Equipe", cell: ({ row }) => row.original.team ?? "—" },
    { accessorKey: "demands", header: "Demandas no mês" },
    { accessorKey: "minutes", header: "Horas no mês", cell: ({ row }) => hours(row.original.minutes) },
    {
      accessorKey: "goal",
      header: "Meta (h/mês)",
      cell: ({ row }) =>
        canEdit ? (
          <GoalInput key={row.original.id} row={row.original} onSaved={() => startTransition(() => router.refresh())} />
        ) : (
          (row.original.goal ?? "—")
        ),
    },
    {
      accessorKey: "occupancy",
      header: "Ocupação",
      cell: ({ row }) =>
        row.original.occupancy === null ? (
          "—"
        ) : (
          <span className={row.original.occupancy > 100 ? "font-semibold text-destructive" : undefined}>{row.original.occupancy}%</span>
        ),
    },
    {
      accessorKey: "openTasks",
      header: "Tarefas abertas",
      cell: ({ row }) => (row.original.lateTasks ? `${row.original.openTasks} (${row.original.lateTasks} atrasada(s))` : row.original.openTasks),
    },
    { accessorKey: "estimatedHours", header: "Horas estimadas em aberto" },
  ]

  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Capacidade" description="Horas entregues, meta e tarefas em aberto por analista">
        <Input
          type="month"
          className="w-44"
          aria-label="Mês"
          value={month}
          onChange={(e) => e.target.value && startTransition(() => router.push(`/operations/workload?month=${e.target.value}`))}
        />
      </PageHeader>
      <DataTable refreshing={isPending} columns={columns} data={data} searchPlaceholder="Buscar analista..." />
    </div>
  )
}
