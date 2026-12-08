"use client"

import DOMPurify from "dompurify"
import { useEffect, useMemo, useRef } from "react"
import { copyAsDocsCodeBlock } from "@/lib/ps-docs/docs-code-block"
import { toast } from "@/lib/toast"

/** Documentation preview, with a "copy as Google Docs code block" button above each script. The
 *  buttons live only in the DOM, so no export carries them. */
export function DocPreviewHtml({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const markup = useMemo(() => ({ __html: DOMPurify.sanitize(html) }), [html])

  useEffect(() => {
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLElement>("[data-lang]") ?? [], (block) => {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = "Copiar como bloco de código"
      button.className = "mt-2 ml-auto block cursor-pointer rounded-md border px-2 py-1 text-xs hover:bg-muted"
      button.onclick = () => {
        if (copyAsDocsCodeBlock(block.textContent ?? "")) toast.success("Copiado — cole no Google Docs")
        else toast.error("Não foi possível copiar para a área de transferência")
      }
      block.before(button)
      return button
    })
    return () => buttons.forEach((b) => b.remove())
  }, [markup])

  return <div ref={ref} className="max-w-none" dangerouslySetInnerHTML={markup} />
}
