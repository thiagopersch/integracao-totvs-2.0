"use client"

import { useEffect, useMemo, useState } from "react"
import { listPortalsSelectiveProcesses } from "@/actions/integrations/ps-portal-docs"
import { onePortalProcesses } from "@/lib/ps-docs/process-selection"
import { Combobox } from "@/components/ui/combobox"
import { Skeleton } from "@/components/ui/skeleton"
import type { PsCredentials } from "@/lib/ps-docs/credential"
import type { PortalProcessRef } from "@/lib/ps-docs/types"
import { toast } from "@/lib/toast"

/** `nome do processo (id)` — the ID stays visible in every option. */
export const processLabel = (process: { id: string | number; name: string }) => `${process.name} (${process.id})`

/**
 * Active selective processes of the picked portal. `key` ties an answer to the session + portal that
 * asked for it, so switching either one never shows the previous list.
 */
export function useProcesses({
  credentials,
  cookieReady,
  idPortal,
}: {
  credentials: PsCredentials
  cookieReady: boolean
  idPortal: string
}) {
  const key = cookieReady && idPortal ? `${credentials.session}|${idPortal}` : ""
  const [state, setState] = useState<{ key: string; processes: PortalProcessRef[] }>({ key: "", processes: [] })

  useEffect(() => {
    if (!key) return
    let alive = true
    const done = (processes: PortalProcessRef[]) => alive && setState({ key, processes })
    listPortalsSelectiveProcesses({ credentials, idPortals: [idPortal] })
      .then((res) => {
        if (!alive) return
        const { processes, error } = onePortalProcesses(res)
        if (error) toast.error(error || "Erro ao listar os processos seletivos do portal")
        done(processes)
      })
      .catch((e: Error) => {
        if (!alive) return
        toast.error(e.message)
        done([])
      })
    return () => {
      alive = false
    }
    // `credentials` is rebuilt from the cookie on each change; `key` already covers both.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const loaded = !!key && state.key === key
  return { processes: loaded ? state.processes : null, loading: !!key && !loaded }
}

export function ProcessSelect({
  processes,
  loading,
  value,
  onChange,
  idPortal,
  id,
  disabled,
  invalid,
}: {
  processes: { id: string | number; name: string }[] | null
  loading: boolean
  value: string
  onChange: (id: string) => void
  idPortal: string
  id?: string
  disabled?: boolean
  invalid?: boolean
}) {
  const items = useMemo(() => {
    const list = (processes ?? []).map((p) => ({ value: String(p.id), label: processLabel(p) }))
    // A process restored from the history (or no longer active) stays visible instead of vanishing.
    if (value && !list.some((item) => item.value === value)) list.unshift({ value, label: `Processo ${value} (${value})` })
    return list
  }, [processes, value])

  if (loading) return <Skeleton className="h-10 w-full" />
  return (
    <Combobox
      id={id}
      items={items}
      value={value}
      onValueChange={onChange}
      placeholder={
        !idPortal
          ? "Selecione o portal primeiro"
          : !processes
            ? "Conecte o cliente para carregar"
            : processes.length === 0
              ? "Nenhum processo ativo"
              : "Selecione o processo seletivo"
      }
      disabled={disabled || !idPortal || items.length === 0}
      aria-invalid={invalid}
    />
  )
}
