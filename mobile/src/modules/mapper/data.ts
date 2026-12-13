/** The open project: cached read plus writes that update the screen before the server answers. */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"

import { errorMessage } from "@/api/client"
import { rpc, rpcKey, useRpc } from "@/api/rpc"
import { useToast } from "@/components/toast"

import type { MapeadorEtapaDTO, MapeadorProjetoDTO } from "./types"

export type ProjectData = {
  projeto: MapeadorProjetoDTO | null
  clientes: { id: string; name: string; color?: string | null }[]
  can: { update: boolean; create: boolean; readThemes: boolean; createThemes: boolean; updateThemes: boolean }
}

export type ProjectStore = ReturnType<typeof useProject>

export function useProject(id: string) {
  const client = useQueryClient()
  const toast = useToast()
  const query = useRpc<ProjectData>("mapeador.project", [id])

  const patch = useCallback(
    (change: (projeto: MapeadorProjetoDTO) => MapeadorProjetoDTO) =>
      client.setQueryData<ProjectData>(rpcKey("mapeador.project", [id]), (old) =>
        old?.projeto ? { ...old, projeto: change(old.projeto) } : old
      ),
    [client, id]
  )
  const reload = () => client.invalidateQueries({ queryKey: ["rpc", "mapeador"] })

  /** Runs a write; a failure shows the message and reloads what the server kept. */
  const write = async <T,>(name: string, ...args: unknown[]): Promise<T | null> => {
    try {
      return await rpc<T>(name, ...args)
    } catch (error) {
      toast(errorMessage(error), "error")
      await reload()
      return null
    }
  }

  const saveStage = (stageId: string, data: Partial<MapeadorEtapaDTO>) => {
    patch((p) => ({ ...p, etapas: p.etapas.map((e) => (e.id === stageId ? { ...e, ...data } : e)) }))
    return write("mapeador.updateStage", stageId, id, data)
  }

  return { id, query, projeto: query.data?.projeto ?? null, patch, reload, write, saveStage }
}
