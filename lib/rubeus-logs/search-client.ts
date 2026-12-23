import type { SearchRubeusLogsResult } from "@/lib/rubeus-logs/server/search"
import type { LogFilterInput } from "@/schemas/rubeus-logs.schema"

/** Throws an `AbortError` when the signal is aborted. */
export async function requestLogSearch(input: LogFilterInput, signal: AbortSignal): Promise<SearchRubeusLogsResult> {
  const res = await fetch("/api/rubeus-logs/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store",
    signal,
  })
  const data = (await res.json().catch(() => null)) as SearchRubeusLogsResult | null
  signal.throwIfAborted()
  return data ?? { success: false, error: `Falha ao buscar os logs (HTTP ${res.status})` }
}
