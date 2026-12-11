"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { syncProjectTasks } from "@/actions/project-tasks"
import type { TaskDetail } from "@/components/projects/workspace/types"

/**
 * State behind the task panel's quiet saves: the task returned by the last save (until the server
 * sends a newer one) and the single sync of the workspace once the panel closes.
 */
export function useSheetTask(projectId: string, serverTask: TaskDetail | null, open: boolean) {
  const [local, setLocal] = useState<{ base: TaskDetail; task: TaskDetail } | null>(null)
  const task = serverTask && local?.base === serverTask ? local.task : serverTask

  const dirty = useRef(false)
  const isOpen = useRef(open)

  const sync = useCallback(() => {
    if (!dirty.current) return
    dirty.current = false
    void syncProjectTasks(projectId).catch(() => {})
  }, [projectId])

  useEffect(() => {
    isOpen.current = open
    if (!open) sync()
  }, [open, sync])
  // Leaving the page with the panel still open.
  useEffect(() => sync, [sync])

  /** Call when a save starts and when it ends — one that ends after closing still gets synced. */
  const onSaved = useCallback(
    (next?: TaskDetail) => {
      dirty.current = true
      if (next && serverTask && next.id === serverTask.id) setLocal({ base: serverTask, task: next })
      if (!isOpen.current) sync()
    },
    [serverTask, sync],
  )

  return { task, onSaved }
}
