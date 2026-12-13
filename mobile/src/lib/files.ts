/**
 * Files in and out of the app. The web's exports return `{ base64, fileName }` (xlsx, docx, pdf,
 * zip); here they are written to the cache and handed to the system share sheet (save to Files,
 * open in Excel/Word, send). Picked files go back to the server as base64, like the web uploads.
 */
import * as DocumentPicker from "expo-document-picker"
import { File, Paths } from "expo-file-system"
import * as Print from "expo-print"
import * as Sharing from "expo-sharing"

const MIME: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  zip: "application/zip",
  csv: "text/csv",
  json: "application/json",
  txt: "text/plain",
  xml: "application/xml",
  sql: "text/plain",
  html: "text/html",
  md: "text/markdown",
}

const UTI: Record<string, string> = {
  xlsx: "org.openxmlformats.spreadsheetml.sheet",
  docx: "org.openxmlformats.wordprocessingml.document",
  pdf: "com.adobe.pdf",
  zip: "public.zip-archive",
  csv: "public.comma-separated-values-text",
  json: "public.json",
  txt: "public.plain-text",
  xml: "public.xml",
  html: "public.html",
}

const extensionOf = (fileName: string) => fileName.split(".").pop()?.toLowerCase() ?? ""

/** A safe file name for the cache (no path separators). */
export function safeFileName(fileName: string): string {
  const cleaned = fileName.replace(/[/\\?%*:|"<>]/g, "-").trim()
  return cleaned || "arquivo"
}

function write(fileName: string): File {
  const file = new File(Paths.cache, safeFileName(fileName))
  if (file.exists) file.delete()
  file.create()
  return file
}

/** Saves a base64 export and opens the share sheet. */
export async function shareBase64(base64: string, fileName: string) {
  const file = write(fileName)
  file.write(base64, { encoding: "base64" })
  await openShare(file, fileName)
}

/** Saves text (SQL, XML, Markdown…) and opens the share sheet. */
export async function shareText(text: string, fileName: string) {
  const file = write(fileName)
  file.write(text)
  await openShare(file, fileName)
}

/** Prints a server-rendered HTML document to PDF and opens the share sheet. */
export async function shareHtmlAsPdf(html: string, fileName: string) {
  const { uri } = await Print.printToFileAsync({ html })
  const file = new File(Paths.cache, safeFileName(fileName.replace(/\.html?$/i, "") + ".pdf"))
  if (file.exists) file.delete()
  new File(uri).move(file)
  await openShare(file, file.name)
}

async function openShare(file: File, fileName: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Este aparelho não permite compartilhar arquivos.")
  const ext = extensionOf(fileName)
  await Sharing.shareAsync(file.uri, { mimeType: MIME[ext], UTI: UTI[ext], dialogTitle: fileName })
}

export type PickedFile = { name: string; mimeType: string; size: number; base64: string }

/** Lets the user pick one file; null when cancelled. `types` are MIME types ("*\/*" = any). */
export async function pickFile(types: string[] = ["*/*"], maxBytes = 15 * 1024 * 1024): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false })
  if (result.canceled || !result.assets?.[0]) return null
  const asset = result.assets[0]
  const file = new File(asset.uri)
  const size = asset.size ?? file.size ?? 0
  if (size > maxBytes) throw new Error(`Arquivo maior que ${Math.round(maxBytes / 1024 / 1024)} MB.`)
  return {
    name: asset.name,
    mimeType: asset.mimeType ?? MIME[extensionOf(asset.name)] ?? "application/octet-stream",
    size,
    base64: await file.base64(),
  }
}

/** Lets the user pick one text file (e.g. a JSON to import) and reads it; null when cancelled. */
export async function pickText(types: string[] = ["application/json"], maxBytes = 5 * 1024 * 1024): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false })
  if (result.canceled || !result.assets?.[0]) return null
  const file = new File(result.assets[0].uri)
  if ((result.assets[0].size ?? file.size ?? 0) > maxBytes) throw new Error(`Arquivo maior que ${Math.round(maxBytes / 1024 / 1024)} MB.`)
  return file.text()
}

/** Picks a spreadsheet and hands its bytes over (parsed on the device); null when cancelled. */
export async function pickSheet(maxBytes = 50 * 1024 * 1024): Promise<{ name: string; bytes: Uint8Array } | null> {
  const types = [MIME.csv, MIME.xlsx, "application/vnd.ms-excel", "text/comma-separated-values"]
  const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false })
  if (result.canceled || !result.assets?.[0]) return null
  const asset = result.assets[0]
  const file = new File(asset.uri)
  if ((asset.size ?? file.size ?? 0) > maxBytes) throw new Error(`Arquivo maior que ${Math.round(maxBytes / 1024 / 1024)} MB.`)
  return { name: asset.name, bytes: await file.bytes() }
}

/** Downloads a server export straight to disk and opens the share sheet. */
export async function shareDownload(source: { url: string; headers: Record<string, string> }, fileName: string) {
  const target = write(fileName)
  target.delete()
  let file: File
  try {
    file = await File.downloadFileAsync(source.url, target, { headers: source.headers })
  } catch {
    throw new Error("Não foi possível baixar o arquivo do servidor.")
  }
  await openShare(file, fileName)
}
