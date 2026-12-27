import { randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { get, put } from "@vercel/blob"

/**
 * Files that only the application may hand out: the stored address is random, never sent to the
 * browser, and the download goes through a route that checks access.
 * Development keeps them in `.storage/` (not served by Next); production uses Vercel Blob.
 *
 * Access is a property of the whole Blob store, so private blobs need a store of their own:
 * with BLOB_PRIVATE_READ_WRITE_TOKEN set, new files go there and only the server can read them.
 * Without it they stay in the public store, protected only by the unguessable address.
 */
const LOCAL_ROOT = () => path.join(process.cwd(), ".storage")

const isPrivateBlobUrl = (url: string) => /^https:\/\/[a-z0-9]+\.private\.blob\.vercel-storage\.com\//i.test(url)

export async function storePrivateFile(file: File, folder: string): Promise<string> {
  const name = `${folder}/${randomUUID()}`
  const body = Buffer.from(await file.arrayBuffer())
  if (process.env.NODE_ENV === "development") {
    await mkdir(path.join(LOCAL_ROOT(), folder), { recursive: true })
    await writeFile(path.join(LOCAL_ROOT(), name), body)
    return `local:${name}`
  }
  const token = process.env.BLOB_PRIVATE_READ_WRITE_TOKEN
  const blob = await put(`private/${name}`, body, {
    ...(token ? { access: "private" as const, token } : { access: "public" as const }),
    addRandomSuffix: true,
    contentType: "application/octet-stream",
  })
  return blob.url
}

export async function readPrivateFile(stored: string): Promise<Uint8Array<ArrayBuffer>> {
  if (stored.startsWith("local:")) {
    const file = path.join(LOCAL_ROOT(), stored.slice("local:".length))
    if (!file.startsWith(LOCAL_ROOT() + path.sep)) throw new Error("Caminho inválido")
    return new Uint8Array(await readFile(file))
  }
  if (isPrivateBlobUrl(stored)) {
    const result = await get(stored, { access: "private", token: process.env.BLOB_PRIVATE_READ_WRITE_TOKEN, useCache: false })
    if (!result?.stream) throw new Error("Arquivo indisponível")
    return new Uint8Array(await new Response(result.stream).arrayBuffer())
  }
  const response = await fetch(stored, { cache: "no-store" })
  if (!response.ok) throw new Error("Arquivo indisponível")
  return new Uint8Array(await response.arrayBuffer())
}
