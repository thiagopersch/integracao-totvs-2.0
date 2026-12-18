/**
 * What the screen already read from the CRM, kept 30 minutes IN THE MEMORY OF THE PAGE ONLY (never
 * localStorage: it is personal data). Opening a contact or a dialog again inside that time asks
 * the server for nothing. A key says where it belongs (`<scope>:<what>`), so one contact's entries
 * are dropped or refreshed together.
 */
export const CLIENT_CACHE_TTL_MS = 30 * 60_000

interface Entry {
  at: number
  value: unknown
  /** Reads it again from the server (revalidating) and stores the new value. */
  refresh?: () => Promise<void>
}

const store = new Map<string, Entry>()

export function cacheGet<T>(key: string, now: () => number = Date.now): T | undefined {
  const hit = store.get(key)
  if (!hit) return undefined
  if (now() - hit.at >= CLIENT_CACHE_TTL_MS) {
    store.delete(key)
    return undefined
  }
  return hit.value as T
}

export function cacheSet(key: string, value: unknown, refresh?: () => Promise<void>, now: () => number = Date.now): void {
  store.set(key, { at: now(), value, refresh })
}

/** Drops every entry whose key starts with `prefix`, except those whose key is in `keep`. */
export function cacheClear(prefix: string, keep: (key: string) => boolean = () => false): void {
  for (const key of [...store.keys()]) if (key.startsWith(prefix) && !keep(key)) store.delete(key)
}

/** Refresh functions of the live entries under `prefix` that contain `part` in their key, at most `limit`. */
export function cacheRefreshers(prefix: string, part: string, limit: number, now: () => number = Date.now): Array<() => Promise<void>> {
  const out: Array<() => Promise<void>> = []
  for (const [key, entry] of store) {
    if (out.length >= limit) break
    if (key.startsWith(prefix) && key.includes(part) && entry.refresh && now() - entry.at < CLIENT_CACHE_TTL_MS) out.push(entry.refresh)
  }
  return out
}

export function resetClientCacheForTests() {
  store.clear()
}
