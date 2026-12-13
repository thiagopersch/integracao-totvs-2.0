import { refresh as nextRefresh, revalidateTag, updateTag as nextUpdateTag } from "next/cache"

/**
 * `updateTag` from next/cache only runs inside a Server Action and throws anywhere else. The mobile
 * API (app/api/mobile) calls the same Server Actions as functions from Route Handlers, so the actions
 * it reuses import this one instead: inside a Server Action it is Next's `updateTag` (read-your-own-
 * writes), in a Route Handler it falls back to `revalidateTag(tag, { expire: 0 })`, which also makes
 * the next read a cache miss.
 */
export function updateTag(tag: string) {
  try {
    nextUpdateTag(tag)
  } catch {
    revalidateTag(tag, { expire: 0 })
  }
}

/**
 * `refresh` from next/cache (re-render the client router after a Server Action) also throws outside
 * a Server Action; from a Route Handler (mobile API) there is no router to refresh, so it is a no-op.
 */
export function refresh() {
  try {
    nextRefresh()
  } catch {
    // Not in a Server Action: nothing to refresh.
  }
}

type PendingTag = { tag: string; profile?: unknown }

const expiresNow = (item: PendingTag) =>
  !item.profile || (typeof item.profile === "object" && (item.profile as { expire?: number }).expire === 0)

/**
 * An action may mark one tag both "expire now" and stale-while-revalidate ("max"); applied after,
 * the second pushes the expiry to the future and the app's next read gets the old value.
 */
export function strongestPerTag<T extends PendingTag>(items: T[]): T[] {
  const expired = new Set(items.filter(expiresNow).map((item) => item.tag))
  return items.filter((item) => expiresNow(item) || !expired.has(item.tag))
}

/**
 * In a Route Handler, Next applies the tags revalidated during the request only AFTER the response
 * is sent (`waitUntil`). The app refetches as soon as a change returns, so that read could still hit
 * the old cache entry. The mobile API calls this before answering: it applies this request's pending
 * revalidations now (the same `executeRevalidates` Next runs afterwards — it then finds nothing to
 * do). Next 16 internals, used defensively: if their shape changes, it does nothing and the old
 * behavior (fresh data a moment later) remains.
 */
export async function flushPendingRevalidations() {
  try {
    const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external")
    const { executeRevalidates } = await import("next/dist/server/revalidation-utils")
    const store = workAsyncStorage.getStore() as { pendingRevalidatedTags?: unknown[] } | undefined
    if (!store?.pendingRevalidatedTags?.length) return
    store.pendingRevalidatedTags = strongestPerTag(store.pendingRevalidatedTags as PendingTag[])
    const pending = executeRevalidates(store as never)
    store.pendingRevalidatedTags = []
    if (pending) await pending
  } catch {
    // Internals unavailable: the revalidation still runs after the response.
  }
}
