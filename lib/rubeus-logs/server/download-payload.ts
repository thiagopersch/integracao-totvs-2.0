import type { Readable } from "node:stream"
import axios from "axios"
import { isRubeusFileUrl } from "@/schemas/rubeus-logs.schema"
import { MAX_PAYLOAD_BYTES } from "@/lib/rubeus-logs/server/payload-box"

/**
 * Downloads the file behind a `sent`/`result` link. The link is signed (a credential): only Rubeus'
 * log bucket is accepted, no redirect is followed, and axios is used instead of the traced `fetch` so
 * the signature never reaches logs. Returns `null` when the file can't be had (expired, too slow).
 */
export async function downloadLogFileText(url: string, signal?: AbortSignal): Promise<string | null> {
  if (!isRubeusFileUrl(url)) return null
  try {
    const response = await axios.get<Readable>(url, {
      responseType: "stream",
      maxRedirects: 0,
      timeout: 60_000,
      signal,
    })
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of response.data) {
      chunks.push(chunk as Buffer)
      size += (chunk as Buffer).length
      // One byte over the cap is enough for `sealPayload` to mark it truncated; leaving the loop closes the stream.
      if (size > MAX_PAYLOAD_BYTES) break
    }
    return Buffer.concat(chunks).toString("utf8")
  } catch {
    return null
  }
}
