"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Chip from "@mui/material/Chip"
import LinearProgress from "@mui/material/LinearProgress"
import TextField from "@mui/material/TextField"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { format, isValid, parseISO } from "date-fns"
import type { ColumnDef } from "@tanstack/react-table"
import { setAnalystHourGoal } from "@/actions/workload"
import { DataTable } from "@/components/shared/data-table"
import { PageHeader } from "@/components/shared/page-header"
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
    <TextField
      type="number"
      size="small"
      variant="standard"
      className="w-24"
      slotProps={{ htmlInput: { min: 0, max: 744, "aria-label": `Meta de horas de ${row.name}` } }}
      value={value}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === "Enter") (e.target as HTMLInputElement).blur()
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
      meta: { minWidth: 180 },
      cell: ({ row }) =>
        row.original.occupancy === null ? (
          "—"
        ) : (
          <div className="flex w-full items-center gap-2">
            <LinearProgress
              variant="determinate"
              value={Math.min(row.original.occupancy, 100)}
              color={row.original.occupancy > 100 ? "error" : "primary"}
              className="h-2 flex-1 rounded-full"
              aria-label={`Ocupação de ${row.original.name}`}
            />
            <span className={row.original.occupancy > 100 ? "font-semibold text-destructive" : undefined}>{row.original.occupancy}%</span>
          </div>
        ),
    },
    {
      accessorKey: "openTasks",
      header: "Tarefas abertas",
      cell: ({ row }) => (
        <span className="inline-flex items-center gap-2">
          {row.original.openTasks}
          {row.original.lateTasks > 0 && <Chip size="small" color="error" variant="outlined" label={`${row.original.lateTasks} atrasada(s)`} />}
        </span>
      ),
    },
    { accessorKey: "estimatedHours", header: "Horas estimadas em aberto" },
  ]

  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Capacidade" description="Horas entregues, meta e tarefas em aberto por analista">
        <DatePicker
          label="Mês"
          views={["year", "month"]}
          openTo="month"
          format="MM/yyyy"
          className="w-48"
          value={parseISO(`${month}-01`)}
          onAccept={(next) => next && isValid(next) && startTransition(() => router.push(`/operations/workload?month=${format(next, "yyyy-MM")}`))}
          slotProps={{ textField: { size: "small" } }}
        />
      </PageHeader>
      <DataTable refreshing={isPending} columns={columns} data={data} searchPlaceholder="Buscar analista..." />
    </div>
  )
}
