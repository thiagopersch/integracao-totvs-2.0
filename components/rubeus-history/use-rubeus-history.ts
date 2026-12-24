"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { getRubeusGeneration, listRubeusClients, saveRubeusGeneration, type RubeusClientOption, type RubeusGenerationDetail } from "@/actions/rubeus-history"
import type { RubeusTool } from "@/lib/rubeus-history/tools"
import { toast } from "@/lib/toast"

/** What the "Cliente" field needs from the hook — independent of the tool's params/result types. */
export type RubeusHistoryField = Pick<
  ReturnType<typeof useRubeusHistory>,
  "clients" | "clientId" | "selectClient" | "clientError" | "restored" | "clientsFailed" | "reloadClients" | "historyId"
>

/**
 * Client link + generation history for one Rubeus tool page:
 * - loads the client options and holds the (mandatory) selected client;
 * - `requireClient()` blocks a run without a client;
 * - `save()` stores a finished generation in the client's history;
 * - `?history=<id>` reopens a saved generation through `onRestore`.
 */
export function useRubeusHistory<TParams extends Record<string, unknown>, TResult>(
  tool: RubeusTool,
  onRestore?: (generation: { clientId: string; title: string; params: TParams; result: TResult }) => void
) {
  const [clients, setClients] = useState<RubeusClientOption[] | null>(null)
  const [clientId, setClientId] = useState("")
  const [clientError, setClientError] = useState(false)
  const [restored, setRestored] = useState<Pick<RubeusGenerationDetail, "id" | "title" | "createdAt"> | null>(null)
  const searchParams = useSearchParams()
  const historyId = searchParams.get("history")
  const restoreRef = useRef(onRestore)
  useEffect(() => {
    restoreRef.current = onRestore
  })

  const [clientsFailed, setClientsFailed] = useState(false)
  const [clientsAttempt, setClientsAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    listRubeusClients()
      .then((list) => alive && setClients(list))
      .catch(() => {
        if (!alive) return
        setClients([])
        setClientsFailed(true)
      })
    return () => {
      alive = false
    }
  }, [clientsAttempt])

  const reloadClients = useCallback(() => {
    setClientsFailed(false)
    setClients(null)
    setClientsAttempt((n) => n + 1)
  }, [])

  useEffect(() => {
    if (!historyId) return
    let alive = true
    void getRubeusGeneration(historyId).then((res) => {
      if (!alive) return
      if (!res.success) {
        toast.error(res.error)
        return
      }
      const g = res.generation
      if (g.tool !== tool) return
      setClientId(g.clientId)
      setRestored({ id: g.id, title: g.title, createdAt: g.createdAt })
      restoreRef.current?.({ clientId: g.clientId, title: g.title, params: g.params as TParams, result: g.result as TResult })
    })
    return () => {
      alive = false
    }
  }, [historyId, tool])

  const client = clients?.find((c) => c.id === clientId) ?? null

  const selectClient = useCallback((id: string) => {
    setClientId(id)
    if (id) setClientError(false)
  }, [])

  /** Returns false (and flags the field) when no client is selected. */
  const requireClient = useCallback(() => {
    if (clientId) return true
    setClientError(true)
    toast.error("Selecione o cliente antes de executar")
    return false
  }, [clientId])

  const save = useCallback(
    async (title: string, params: TParams, result: TResult) => {
      if (!clientId) return
      const res = await saveRubeusGeneration({ clientId, tool, title, params, result })
      if (res.success) toast.success("Salvo no histórico do cliente")
      else toast.error(`Não foi possível salvar no histórico: ${res.error}`)
    },
    [clientId, tool]
  )

  return { tool, clientsFailed, reloadClients, clients, client, clientId, selectClient, clientError, requireClient, save, restored, historyId }
}
