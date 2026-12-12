import { revalidateTag, updateTag as nextUpdateTag } from "next/cache"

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
