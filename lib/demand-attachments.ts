/** What a demand accepts as attachment. 4 MB: Vercel refuses request bodies above 4.5 MB. */
export const ATTACHMENT_MAX_BYTES = 4 * 1024 * 1024
export const ATTACHMENT_EXTENSIONS = [
  "png", "jpg", "jpeg", "webp", "gif", "pdf", "txt", "log", "csv", "xml", "json", "sql",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "zip",
]

/** Why the file is refused, or null. */
export function attachmentError(file: { name: string; size: number }): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? ""
  if (!file.name.includes(".") || !ATTACHMENT_EXTENSIONS.includes(extension)) {
    return `Tipo de arquivo não aceito. Use: ${ATTACHMENT_EXTENSIONS.join(", ")}.`
  }
  if (file.size === 0) return "O arquivo está vazio."
  if (file.size > ATTACHMENT_MAX_BYTES) return "O arquivo passa de 4 MB."
  return null
}
