import { listProjectTasksForDemand } from "@/actions/project-tasks"
import { mobileRoute } from "@/lib/mobile-api"

/** Tasks a demand can be logged on (demand form's "Tarefa"). */
export const GET = mobileRoute<{ id: string }>(async (_request, { id }) => {
  return { data: await listProjectTasksForDemand(id) }
})
