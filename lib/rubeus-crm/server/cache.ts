import { createHash } from "node:crypto"
import { redis } from "@/lib/redis"
import { decryptSecret, encryptSecret } from "@/lib/secret-box"

/**
 * Cache of what the CRM answered, already normalized (never the raw answer): kept 30 minutes so a
 * contact opened again costs the client's CRM nothing. It holds personal data, so:
 * - the key is a SHA-256 of its parts (organization, account/channel, host, id) — no id in clear;
 * - in Redis the value is encrypted (AES-256-GCM, `secret-box`) and expires by itself;
 * - without Redis (dev, Docker) it lives in this process's memory only.
 * A cache that fails never fails the read: it behaves as a miss.
 */
export const CRM_CACHE_TTL_MS = 30 * 60_000
const MAX_MEMORY_ENTRIES = 300

const memory = new Map<string, { at: number; json: string }>()

export function cacheKey(parts: Array<string | number | null | undefined>): string {
  return `crm:v1:${createHash("sha256").update(parts.map((p) => String(p ?? "")).join("\u001f")).digest("hex")}`
}

async function read(key: string, ttlMs: number, now: number): Promise<string | null> {
  const local = memory.get(key)
  if (local && now - local.at < ttlMs) return local.json
  if (!redis) return null
  try {
    const stored = await redis.get<string>(key)
    return typeof stored === "string" ? decryptSecret(stored) : null
  } catch {
    return null
  }
}

async function write(key: string, ttlMs: number, json: string, now: number): Promise<void> {
  if (memory.size >= MAX_MEMORY_ENTRIES) {
    const oldest = memory.keys().next().value
    if (oldest !== undefined) memory.delete(oldest)
  }
  memory.set(key, { at: now, json })
  if (!redis) return
  try {
    await redis.set(key, encryptSecret(json), { ex: Math.ceil(ttlMs / 1000) })
  } catch {
    /* Redis (or the key) unavailable: the memory copy still serves this process */
  }
}

/**
 * `load` runs only on a miss — or always, when `force` is set, replacing what was kept.
 * Failures of `load` are not cached.
 */
export async function crmCached<T>(
  parts: Array<string | number | null | undefined>,
  load: () => Promise<T>,
  options: { force?: boolean; ttlMs?: number; now?: () => number } = {}
): Promise<T> {
  const ttlMs = options.ttlMs ?? CRM_CACHE_TTL_MS
  const now = options.now ?? Date.now
  const key = cacheKey(parts)
  if (!options.force) {
    const hit = await read(key, ttlMs, now())
    if (hit !== null) {
      try {
        return JSON.parse(hit) as T
      } catch {
        /* corrupt entry: reload */
      }
    }
  }
  const value = await load()
  const json = JSON.stringify(value)
  if (json !== undefined) await write(key, ttlMs, json, now())
  return value
}

export function resetCrmCacheForTests() {
  memory.clear()
}
