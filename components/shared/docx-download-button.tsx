"use client"

import { useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "@/lib/toast"

/**
 * "Baixar .docx" of every generated document. Building the file (lazy-loaded docx library + the
 * document itself) takes a moment: the button shows it, ignores repeated clicks (which used to
 * download the file twice) and reports a failure instead of failing silently.
 */
export function DocxDownloadButton({ onDownload }: { onDownload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)

  async function run() {
    if (busy) return
    setBusy(true)
    try {
      await onDownload()
    } catch {
      toast.error("Não foi possível gerar o arquivo .docx")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void run()} disabled={busy} aria-busy={busy}>
      {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
      {busy ? "Gerando .docx…" : "Baixar .docx"}
    </Button>
  )
}
