/** Browser-side downscale before an upload: the host refuses request bodies over 4.5 MB before the app sees them. */
const RASTER = new Set(["image/jpeg", "image/png", "image/webp"])
const SKIP_UP_TO_BYTES = 1024 * 1024

export async function shrinkImage(file: File, maxDimension = 2000): Promise<File> {
  if (!RASTER.has(file.type) || file.size <= SKIP_UP_TO_BYTES) return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.85))
    // A browser that can't encode the type hands back a PNG: keep the name and type honest.
    if (!blob || blob.size >= file.size) return file
    const extension = blob.type.split("/")[1]
    return new File([blob], file.name.replace(/\.[^.]*$/, "") + `.${extension}`, { type: blob.type })
  } catch {
    return file
  }
}
