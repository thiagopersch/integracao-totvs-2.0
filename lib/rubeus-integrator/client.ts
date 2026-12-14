import type { RubeusAccountErrorCode, RubeusAccountFailure } from "@/lib/rubeus-account/types"
import type { IntegratorFilter, IntegratorLogRow, IntegratorOptions } from "@/lib/rubeus-integrator/types"

type Result<T> = { success: true; data: T } | { success: false; error: string; code: RubeusAccountErrorCode }

async function post<T>(url: string, body: unknown, signal: AbortSignal): Promise<Result<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal,
    })
    const data = (await res.json().catch(() => null)) as (T & Partial<RubeusAccountFailure>) | null
    if (res.ok && data) return { success: true, data }
    return { success: false, error: data?.error ?? "Falha ao falar com a Rubeus", code: data?.code ?? "upstream" }
  } catch {
    return { success: false, error: "Sem conexão com o servidor", code: "upstream" }
  }
}

export const fetchIntegratorLogs = (input: { session: string; filter?: IntegratorFilter }, signal: AbortSignal) =>
  post<{ logs: IntegratorLogRow[] }>("/api/rubeus-integrator/logs", input, signal)

export const fetchIntegratorOptions = (input: { session: string }, signal: AbortSignal) =>
  post<IntegratorOptions>("/api/rubeus-integrator/options", input, signal)
