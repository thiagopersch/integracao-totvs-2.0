import { RubeusAccountError } from "@/lib/rubeus-account/server/errors"
import { INTEGRATOR_ORIGIN, type RubeusHttp } from "@/lib/rubeus-account/server/http"
import type { IntegratorIdentity } from "@/lib/rubeus-account/server/account"
import type { IntegratorFilter, IntegratorLogRow, IntegratorOption, IntegratorOptions } from "@/lib/rubeus-integrator/types"
import { METHOD_PATTERN } from "@/schemas/rubeus-integrator.schema"

/** The log requests of "Integração TOTVS" (`/log-integration`), as its page sends them. */

/** `getLogData` brings about 1000 rows with their payloads: the default 30 s is not enough. */
export const LOGS_MIN_TIMEOUT_MS = 180_000

type Json = Record<string, unknown>

const str = (v: unknown): string | null => (v === null || v === undefined ? null : typeof v === "string" ? v : JSON.stringify(v))

async function post(http: RubeusHttp, path: string, body: unknown): Promise<unknown[]> {
  const res = await http.request(path, {
    method: "POST",
    url: `${INTEGRATOR_ORIGIN}/api/${path}`,
    headers: { Origin: INTEGRATOR_ORIGIN, Referer: `${INTEGRATOR_ORIGIN}/log-integration` },
    json: body,
  })
  if (res.status === 401 || res.status === 403 || res.status === 419) {
    throw new RubeusAccountError("expired", "A sessão do Integrador expirou — reconecte o cliente.", { step: path, status: res.status })
  }
  const list = Array.isArray(res.data) ? res.data : (res.data as Json | null)?.data
  if (res.status < 200 || res.status >= 300 || !Array.isArray(list)) {
    throw new RubeusAccountError("upstream", `O Integrador não respondeu como esperado (${path}, HTTP ${res.status})`, { step: path, status: res.status })
  }
  return list
}

function toRows(list: unknown[]): IntegratorLogRow[] {
  return (list as Json[])
    .map((r) => ({
      id: Number(r.id),
      sentence: String(r.sentence ?? ""),
      uri: String(r.uri ?? ""),
      request: str(r.request),
      response: str(r.response),
      created_at: String(r.created_at ?? ""),
    }))
    .filter((r) => Number.isFinite(r.id))
}

export const hasFilter = (f: IntegratorFilter) => !!(f.sentenceIds.length || f.methods.length || f.success.length || (f.from && f.to))

/** Body of `search-filter`: unset filters go as null, method URLs go quoted, as the page does. */
export function searchFilterBody(filter: IntegratorFilter, identity: IntegratorIdentity) {
  const list = <T>(values: T[]) => (values.length ? values : null)
  return [
    {
      sql: list(filter.sentenceIds),
      method: list(filter.methods.map((uri) => `'${uri}'`)),
      created_at: filter.from && filter.to ? { begin: `${filter.from} 00:00:00`, end: `${filter.to} 23:59:59` } : null,
      success: list(filter.success.map((s) => (s ? 1 : 0))),
      search: null,
    },
    identity,
  ]
}

/** The most recent logs, or the ones matching the filter. */
export async function listIntegratorLogs(http: RubeusHttp, identity: IntegratorIdentity, filter?: IntegratorFilter) {
  const list =
    filter && hasFilter(filter)
      ? await post(http, "search-filter", searchFilterBody(filter, identity))
      : await post(http, "getLogData", identity)
  return toRows(list)
}

export function sentenceOptions(list: unknown[]): IntegratorOption[] {
  const ids = new Map<string, number[]>()
  for (const item of list as Json[]) {
    const label = String(item.label ?? "")
    const id = Number(item.id)
    if (label && Number.isInteger(id) && id > 0) ids.set(label, [...(ids.get(label) ?? []), id])
  }
  return [...ids].map(([label, values]) => ({ label, value: values.join(",") })).sort((a, b) => a.label.localeCompare(b.label))
}

export function methodOptions(list: unknown[]): IntegratorOption[] {
  return [
    { value: "totvs", label: "Consulta TOTVS" },
    ...(list as Json[])
      .map((m) => ({ value: String(m.uri ?? ""), label: String(m.label ?? m.uri ?? "") }))
      .filter((m) => m.value !== "totvs" && METHOD_PATTERN.test(m.value)),
  ]
}

export async function listIntegratorOptions(http: RubeusHttp, identity: IntegratorIdentity): Promise<IntegratorOptions> {
  const [sentences, methods] = [await post(http, "filter-sentence", identity), await post(http, "filter-method", identity)]
  return { sentences: sentenceOptions(sentences), methods: methodOptions(methods) }
}
