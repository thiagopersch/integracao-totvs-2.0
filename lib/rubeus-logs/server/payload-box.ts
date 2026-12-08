import { gunzipSync, gzipSync } from "node:zlib"
import { decryptSecret, encryptSecret } from "@/lib/secret-box"

/** Largest `sent`/`result` content kept, in bytes of UTF-8 before compression. */
export const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024

export type SealedPayload = { enc: string; size: number; truncated: boolean }

/**
 * Log payloads hold personal data: compressed and then encrypted before reaching the database.
 * Compressing first also keeps a payload that happens to start with "enc:v1:" from being taken for
 * an already encrypted value.
 */
export function sealPayload(text: string): SealedPayload {
  const bytes = Buffer.from(text, "utf8")
  const truncated = bytes.length > MAX_PAYLOAD_BYTES
  const kept = truncated ? bytes.subarray(0, MAX_PAYLOAD_BYTES) : bytes
  return { enc: encryptSecret(gzipSync(kept).toString("base64")), size: kept.length, truncated }
}

export function openPayload(enc: string): string {
  return gunzipSync(Buffer.from(decryptSecret(enc), "base64")).toString("utf8")
}
