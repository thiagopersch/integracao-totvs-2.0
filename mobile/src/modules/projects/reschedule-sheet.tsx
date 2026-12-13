/** What dragging a bar (Gantt) or a chip (calendar) does on the web: new start and due dates. */
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { useRpcMutation } from "@/api/rpc"
import { DateField } from "@/components/datetime"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"

import { dateKey } from "./shared"
import type { TaskRow } from "./types"

export function RescheduleSheet({ projectId, task, onClose }: { projectId: string; task: TaskRow; onClose: () => void }) {
  const toast = useToast()
  const save = useRpcMutation<{ warning?: string }>("projects.rescheduleTask")
  const [startDate, setStart] = useState(dateKey(task.startDate))
  const [dueDate, setDue] = useState(dateKey(task.dueDate))
  const invalid = !!startDate && !!dueDate && dueDate < startDate

  return (
    <SheetModal
      visible
      title={`Reagendar: ${task.title}`}
      onClose={onClose}
      applyLabel="Salvar"
      applyLoading={save.isPending}
      applyDisabled={invalid}
      onApply={() =>
        save.mutate([projectId, task.id, { startDate, dueDate }], {
          onSuccess: (r) => {
            toast(r.warning ?? "Datas atualizadas")
            onClose()
          },
          onError: (err) => toast(errorMessage(err), "error"),
        })
      }
    >
      <DateField label="Início" value={startDate} onChange={setStart} />
      <DateField label="Prazo" value={dueDate} onChange={setDue} error={invalid ? "Prazo deve ser igual ou posterior ao início" : undefined} />
    </SheetModal>
  )
}
