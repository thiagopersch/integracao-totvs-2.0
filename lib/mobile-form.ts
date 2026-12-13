/** Pure helpers of the mobile API (no Next/auth imports, so unit tests can load them). */

export type FormValue = string | number | boolean | null | undefined | string[] | Record<string, unknown>

/**
 * JSON body → the FormData the Server Actions parse. Arrays become repeated keys (`getAll`; an empty
 * one is left out, never posted as [""] — an empty id would reach the database), objects are
 * JSON-encoded (e.g. a demand's `recurrence`), null becomes "" (= clear), undefined is left out
 * (= keep, on updates).
 */
export function toFormData(body: Record<string, FormValue>): FormData {
  const form = new FormData()
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) if (item !== "") form.append(key, String(item))
    } else if (value === null) form.append(key, "")
    else if (typeof value === "object" && isUpload(value)) form.append(key, uploadToFile(value.__file))
    else if (typeof value === "object") form.append(key, JSON.stringify(value))
    else form.append(key, String(value))
  }
  return form
}

/** A file picked in the app, sent inside a JSON body: `{ __file: { name, type, base64 } }`. */
export type MobileUpload = { __file: { name: string; type: string; base64: string } }

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024

function isUpload(value: object): value is MobileUpload {
  const file = (value as { __file?: unknown }).__file as Record<string, unknown> | undefined
  return !!file && typeof file.name === "string" && typeof file.type === "string" && typeof file.base64 === "string"
}

/** The upload as the File a web <input type="file"> would post (same size limits apply downstream). */
export function uploadToFile(upload: MobileUpload["__file"]): File {
  const bytes = Buffer.from(upload.base64, "base64")
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error("Arquivo maior que 15 MB.")
  return new File([bytes], upload.name.replace(/[/\\]/g, "-"), { type: upload.type })
}
