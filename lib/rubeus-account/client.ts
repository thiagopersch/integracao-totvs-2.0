import type { RubeusAccessResponse, RubeusAccountErrorCode, RubeusAccountFailure, RubeusLoginResponse } from "@/lib/rubeus-account/types"

type Result<T> = { success: true; data: T } | { success: false; error: string; code: RubeusAccountErrorCode }

async function post<T>(url: string, body: unknown): Promise<Result<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    })
    const data = (await res.json().catch(() => null)) as (T & Partial<RubeusAccountFailure>) | null
    if (res.ok && data) return { success: true, data }
    return { success: false, error: data?.error ?? "Falha ao falar com a Rubeus", code: data?.code ?? "upstream" }
  } catch {
    return { success: false, error: "Sem conexão com o servidor", code: "upstream" }
  }
}

export const rubeusLogin = (input: { email: string; password: string }) => post<RubeusLoginResponse>("/api/rubeus-session", input)

export const rubeusAccess = (input: { ticket: string; clientId: string; crmId?: string; app?: "enrollment" | "integrator" }) => post<RubeusAccessResponse>("/api/rubeus-session/access", input)

/** "Entrar com conta salva": the server decrypts the account — the browser only names it. */
export const rubeusLoginSaved = (input: { credentialId: string }) => post<RubeusLoginResponse>("/api/rubeus-session/saved", input)
