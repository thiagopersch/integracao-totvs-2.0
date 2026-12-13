/** NDJSON streams of the web tools (/stream/...), read as they arrive. */
import { fetch } from "expo/fetch"

import { ApiError, authorizedUrl } from "./client"

export async function apiStream<T>(path: string, body: unknown, onEvent: (event: T) => void, signal?: AbortSignal) {
  const { url, headers } = authorizedUrl(path)
  let response: Awaited<ReturnType<typeof fetch>>
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError(0, "NETWORK", "Sem conexão com o servidor. Verifique sua internet e tente novamente.")
  }
  if (!response.ok || !response.body) {
    const data = (await response.json().catch(() => null)) as { error?: string; result?: { error?: string } } | null
    throw new ApiError(response.status, `HTTP_${response.status}`, data?.error ?? data?.result?.error ?? "A leitura falhou.")
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  const flush = (text: string) => {
    for (const line of text.split("\n")) if (line.trim()) onEvent(JSON.parse(line) as T)
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const end = buffer.lastIndexOf("\n")
    if (end >= 0) {
      flush(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
    }
  }
  flush(buffer + decoder.decode())
}
