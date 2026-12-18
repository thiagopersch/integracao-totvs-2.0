/**
 * Protects the client's production CRM from us. Every request to one CRM host goes through here:
 * - ONE request at a time per host, with a minimum gap between them (default 1 s);
 * - identical requests inside the TTL are answered from memory (and concurrent twins share one call);
 * - no retries anywhere (a 429/5xx is reported, never hammered).
 * State is per server process; it only ever makes us slower, never wrong.
 */

export const MIN_GAP_MS = 1000
const MAX_CACHE_ENTRIES = 500

const lanes = new Map<string, Promise<unknown>>()
const lastCall = new Map<string, number>()
const cache = new Map<string, { at: number; value: Promise<unknown> }>()

export interface GatewayClock {
  now: () => number
  sleep: (ms: number) => Promise<void>
}

const realClock: GatewayClock = { now: () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }

/** Runs `fn` after every earlier call to `host` finished and `minGapMs` passed since the last one started. */
export function scheduleForHost<T>(host: string, fn: () => Promise<T>, minGapMs = MIN_GAP_MS, clock: GatewayClock = realClock): Promise<T> {
  const previous = lanes.get(host) ?? Promise.resolve()
  const run = previous
    .catch(() => undefined)
    .then(async () => {
      const wait = (lastCall.get(host) ?? 0) + minGapMs - clock.now()
      if (wait > 0) await clock.sleep(wait)
      lastCall.set(host, clock.now())
      return fn()
    })
  lanes.set(
    host,
    run.catch(() => undefined)
  )
  return run
}

/** Memoizes `fn` for `ttlMs` under `key` (failures are not kept). */
export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const hit = cache.get(key)
  if (hit && now() - hit.at < ttlMs) return hit.value as Promise<T>
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  const value = fn()
  cache.set(key, { at: now(), value })
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key)
  })
  return value
}

export function resetGatewayForTests() {
  lanes.clear()
  lastCall.clear()
  cache.clear()
}
