/**
 * Portals and selective processes of the connected client, and the stage-by-stage reading of one
 * process (web lib/ps-docs/client/load-process-doc). They live only in Rubeus: cached in memory
 * while the screen is open (gcTime 0) and never keyed by the cookie itself.
 */
import { useQuery } from "@tanstack/react-query"

import { rpcWithTimeout } from "@/api/rpc"

export type Portal = { id: number; title: string }
export type PortalProcesses = {
  idPortal: string
  processes: { id: string; identifier?: string; name: string }[]
  error?: string
}
export type ProcessRef = { id: string; identifier: string; name: string; portal?: { id: string; title: string } }
export type ProcessDoc = { tituloPortal: string; idPs: string; identifier?: string; idPortal?: string; etapas: unknown[] }
export type ProcessDocState = {
  ref: ProcessRef
  status: "pending" | "loading" | "done" | "error"
  progress?: { done: number; total: number }
  doc?: ProcessDoc
  warnings: string[]
  error?: string
}
export type PortalOverview = { idPortal: string | number; geral: { nome: string }; warnings?: string[] }

export const processKey = (idPortal: string | number, idPs: string | number) => `${idPortal}:${idPs}`

export const parseProcessKey = (key: string) => {
  const [idPortal, idPs] = key.split(":")
  return { idPortal, idPs }
}

export function runTitle(idPortals: string[], overviews: PortalOverview[], processCount?: number): string {
  const name = overviews[0]?.geral.nome
  const portals =
    idPortals.length === 1
      ? `Portal ${idPortals[0]}${name ? ` — ${name}` : ""}`
      : `${idPortals.length} portais`
  return processCount !== undefined && overviews.length === 0 ? `${processCount} processos · ${portals}` : portals
}

const REQUIRED_COOKIES = ["client_id", "inscricoes_session", "xsrf-token"]
export const cookieReady = (cookie: string) => {
  const lower = cookie.toLowerCase()
  return REQUIRED_COOKIES.every((name) => lower.includes(`${name}=`))
}

/** Short non-reversible mark of a cookie, so query keys never hold the cookie. */
export function cookieMark(cookie: string): string {
  let hash = 5381
  for (let i = 0; i < cookie.length; i++) hash = (hash * 33 + cookie.charCodeAt(i)) | 0
  return `${cookie.length}:${hash}`
}

export function usePortals(cookie: string) {
  return useQuery({
    queryKey: ["rubeus-portals", cookieMark(cookie)],
    queryFn: () =>
      rpcWithTimeout<{ portals: Portal[]; warning?: string }>(90_000, "rubeus.portals", cookie),
    enabled: cookieReady(cookie),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
}

export function usePortalProcesses(cookie: string, idPortals: string[]) {
  return useQuery({
    queryKey: ["rubeus-processes", cookieMark(cookie), idPortals],
    queryFn: () =>
      rpcWithTimeout<{ results: PortalProcesses[] }>(120_000, "rubeus.processes", cookie, idPortals),
    enabled: cookieReady(cookie) && idPortals.length > 0,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
}

type StageList = {
  tituloPortal?: string
  idPs?: string
  stages: { ref: unknown; label: string }[]
  fieldCatalogEntries: unknown
  actionCatalogEntries?: unknown
  catalogWarnings?: string[]
}

export class Cancelled extends Error {}

/** One process, stage by stage; a failing stage becomes a warning instead of losing the rest. */
export async function readProcess(
  cookie: string,
  input: { idPortal: string; idPs: string; crmDomain: string; name?: string },
  onProgress: (doc: ProcessDoc, warnings: string[], done: number, total: number) => void,
  cancelled: () => boolean
): Promise<{ doc: ProcessDoc; warnings: string[] }> {
  const { idPortal, idPs, crmDomain } = input
  const list = await rpcWithTimeout<StageList>(180_000, "rubeus.stages", cookie, { idPortal, idPs, crmDomain })
  let doc: ProcessDoc = {
    tituloPortal: list.tituloPortal ?? input.name ?? `Processo Seletivo ${idPs}`,
    idPs: list.idPs ?? idPs,
    etapas: [],
  }
  const warnings = [...(list.catalogWarnings ?? [])]
  onProgress(doc, warnings, 0, list.stages.length)
  let done = 0
  for (const stage of list.stages) {
    if (cancelled()) throw new Cancelled()
    try {
      const res = await rpcWithTimeout<{ etapa?: unknown; warnings?: string[] }>(180_000, "rubeus.stage", cookie, {
        idPortal,
        idPs,
        stage: stage.ref,
        fieldCatalogEntries: list.fieldCatalogEntries,
        actionCatalogEntries: list.actionCatalogEntries,
      })
      if (res.etapa) doc = { ...doc, etapas: [...doc.etapas, res.etapa] }
      warnings.push(...(res.warnings ?? []))
    } catch (e) {
      warnings.push(`Etapa "${stage.label}": ${(e as Error).message || "falha ao consultar"}`)
    }
    onProgress(doc, warnings, ++done, list.stages.length)
  }
  return { doc, warnings }
}

/** The pasted cookie as the credentials object some routes take (web parseCookieString). */
export function parseCookie(raw: string) {
  const map = new Map<string, string>()
  for (const part of raw.trim().replace(/^cookie\s*:/i, "").split(/[;\r\n]+/)) {
    const eq = part.indexOf("=")
    if (eq > 0) map.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim())
  }
  return {
    session: map.get("inscricoes_session") ?? "",
    xsrf: map.get("xsrf-token") ?? "",
    clientId: map.get("client_id") ?? "",
    branch: map.get("branch") || "master",
  }
}
