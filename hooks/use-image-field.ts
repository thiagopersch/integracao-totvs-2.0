import { useEffect, useMemo, useState } from "react"
import { shrinkImage } from "@/lib/shrink-image"

export function useImageField(existingUrl: string | null | undefined, maxDimension?: number) {
  const [file, setFile] = useState<File | null>(null)
  const [removed, setRemoved] = useState(false)

  const objectUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [objectUrl])

  const preview = file ? objectUrl : removed ? null : existingUrl || null

  async function select(nextFile: File) {
    setFile(await shrinkImage(nextFile, maxDimension))
    setRemoved(false)
  }

  function remove() {
    setFile(null)
    setRemoved(true)
  }

  function reset() {
    setFile(null)
    setRemoved(false)
  }

  function toFormValue(existing: string | undefined): File | string {
    if (file) return file
    return removed ? "" : existing || ""
  }

  return { file, preview, removed, select, remove, reset, toFormValue }
}
