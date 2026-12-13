/** "Apontar horas": the demand form, linked to the project's client, project and task. */
import { router } from "expo-router"

import type { ProjectRow } from "./types"

export type LogTask = { id: string; title: string; assigneeId: string | null; description?: string | null }

export function logHours(project: ProjectRow, task?: LogTask) {
  if (!project.client) return
  router.push({
    pathname: "/demand/form",
    params: {
      clientId: project.client.id,
      projectId: project.id,
      ...(task
        ? {
            projectTaskId: task.id,
            name: task.title,
            description: task.description?.trim() || task.title,
            assigneeUserId: task.assigneeId ?? "",
          }
        : {}),
    },
  })
}
