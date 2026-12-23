/**
 * Calls of /api/mobile/v1/rpc/<name>: the web's own Server Actions and queries, allow-listed in
 * lib/mobile-rpc/registry.ts on the server. Names are "<module>.<procedure>" (e.g. "tags.list");
 * every cached read is keyed ["rpc", module, name, ...args], so a mutation refreshes a whole module
 * (or the modules it lists in `invalidate`).
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query"

import { api } from "./client"
import type { Meta } from "./types"

export async function rpc<T = unknown>(name: string, ...args: unknown[]): Promise<T> {
  return rpcWithTimeout<T>(60_000, name, ...args)
}

/** For the few calls that wait on a third party longer than a minute (AI answers). */
export async function rpcWithTimeout<T = unknown>(timeoutMs: number, name: string, ...args: unknown[]): Promise<T> {
  const response = await api<{ result: T }>(`/rpc/${encodeURIComponent(name)}`, {
    method: "POST",
    body: { args },
    timeoutMs,
  })
  return response.result
}

export const moduleOf = (name: string) => name.split(".")[0]

export const rpcKey = (name: string, args: unknown[] = []) => ["rpc", moduleOf(name), name, ...args] as const

/** `rpcWithTimeout` that the user can cancel. */
export async function rpcCancellable<T = unknown>(signal: AbortSignal, timeoutMs: number, name: string, ...args: unknown[]): Promise<T> {
  const response = await api<{ result: T }>(`/rpc/${encodeURIComponent(name)}`, {
    method: "POST",
    body: { args },
    timeoutMs,
    signal,
  })
  return response.result
}

/** A cached read. `args` are part of the key: pass stable values (memoize objects). */
export function useRpc<T>(
  name: string,
  args: unknown[] = [],
  options: Omit<UseQueryOptions<T, Error, T, readonly unknown[]>, "queryKey" | "queryFn"> = {}
) {
  return useQuery({
    queryKey: rpcKey(name, args),
    queryFn: () => rpc<T>(name, ...args),
    ...options,
  })
}

export type ListQuery = {
  search?: string
  sort?: { field: string; direction: "asc" | "desc" }
  filters?: Record<string, string | boolean | undefined>
  pageSize?: number
}

export type PagedResult<T> = { data: T[]; meta: Meta }

/**
 * A paged list (web ListParams → `{ data, meta }`), loaded page by page. `extraArgs` go after the
 * params (e.g. the client filter of departments.list).
 */
export function useRpcList<T>(name: string, query: ListQuery, extraArgs: unknown[] = [], enabled = true) {
  return useInfiniteQuery({
    queryKey: [...rpcKey(name, [query, ...extraArgs]), "infinite"],
    initialPageParam: 1,
    enabled,
    queryFn: ({ pageParam }) =>
      rpc<PagedResult<T>>(name, { ...query, page: pageParam, pageSize: query.pageSize ?? 20 }, ...extraArgs),
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
    placeholderData: (previous) => previous,
  })
}

/**
 * A call that changes data. On success the procedure's module is refreshed, plus `invalidate`
 * (other modules, or legacy keys such as "demands" / "dashboard" of src/api/hooks.ts).
 */
export function useRpcMutation<T = unknown, A extends unknown[] = unknown[]>(
  name: string,
  options: { invalidate?: string[]; onSuccess?: (result: T) => void } = {}
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (args: A) => rpc<T>(name, ...args),
    onSuccess: (result) => {
      for (const mod of [moduleOf(name), ...(options.invalidate ?? [])]) {
        void client.invalidateQueries({ queryKey: ["rpc", mod] })
        void client.invalidateQueries({ queryKey: [mod] })
      }
      options.onSuccess?.(result)
    },
  })
}
