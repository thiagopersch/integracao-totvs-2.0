"use client"

import DOMPurify from "dompurify"
import { useEffect, useMemo, useRef } from "react"
import { copyAsDocsCodeBlock } from "@/lib/ps-docs/docs-code-block"
import { toast } from "@/lib/toast"

/** Documentation preview, with "minimize" and "copy as Google Docs code block" buttons above each
 *  script. Both live only in the DOM, so no export carries them or the collapsed state. */
export function DocPreviewHtml({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const markup = useMemo(() => ({ __html: DOMPurify.sanitize(html) }), [html])

  useEffect(() => {
    const bars = Array.from(ref.current?.querySelectorAll<HTMLElement>("[data-lang]") ?? [], (block) => {
      const bar = document.createElement("div")
      bar.className = "mt-2 flex justify-end gap-2"
      const add = (label: string, onClick: (button: HTMLButtonElement) => void) => {
        const button = document.createElement("button")
        button.type = "button"
        button.textContent = label
        button.className = "cursor-pointer rounded-md border px-2 py-1 text-xs hover:bg-muted"
        button.onclick = () => onClick(button)
        bar.append(button)
        return button
      }
      // The blocks carry an inline `display`, so the `hidden` attribute would not hide them.
      const display = block.style.display
      const setCollapsed = (button: HTMLButtonElement, collapsed: boolean) => {
        block.style.display = collapsed ? "none" : display
        button.textContent = collapsed ? "Mostrar script" : "Minimizar"
        button.setAttribute("aria-expanded", String(!collapsed))
      }
      // Scripts start collapsed.
      setCollapsed(
        add("", (button) => setCollapsed(button, block.style.display !== "none")),
        true
      )
      add("Copiar como bloco de código", () => {
        if (copyAsDocsCodeBlock(block.textContent ?? "")) toast.success("Copiado — cole no Google Docs")
        else toast.error("Não foi possível copiar para a área de transferência")
      })
      block.before(bar)
      return { bar, block, display }
    })
    return () =>
      bars.forEach(({ bar, block, display }) => {
        bar.remove()
        block.style.display = display
      })
  }, [markup])

  return <div ref={ref} className="max-w-none" dangerouslySetInnerHTML={markup} />
}
