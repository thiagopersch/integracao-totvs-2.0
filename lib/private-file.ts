import { randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { put } from "@vercel/blob"

/**
 * Files that only the application may hand out: the stored address is random, never sent to the
 * browser, and the download goes through a route that checks access.
 * Development keeps them in `.storage/` (not served by Next); production uses Vercel Blob.
 */
const LOCAL_ROOT = () => path.join(process.cwd(), ".storage")

export async function storePrivateFile(file: File, folder: string): Promise<string> {
  const name = `${folder}/${randomUUID()}`
  const body = Buffer.from(await file.arrayBuffer())
  if (process.env.NODE_ENV === "development") {
    await mkdir(path.join(LOCAL_ROOT(), folder), { recursive: true })
    await writeFile(path.join(LOCAL_ROOT(), name), body)
    return `local:${name}`
  }
  const blob = await put(`private/${name}`, body, { access: "public", addRandomSuffix: true, contentType: "application/octet-stream" })
  return blob.url
}

export async function readPrivateFile(stored: string): Promise<Uint8Array<ArrayBuffer>> {
  if (stored.startsWith("local:")) {
    const file = path.join(LOCAL_ROOT(), stored.slice("local:".length))
    if (!file.startsWith(LOCAL_ROOT() + path.sep)) throw new Error("Caminho inválido")
    return new Uint8Array(await readFile(file))
  }
  const response = await fetch(stored, { cache: "no-store" })
  if (!response.ok) throw new Error("Arquivo indisponível")
  return new Uint8Array(await response.arrayBuffer())
}
