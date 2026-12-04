"use client"

import DOMPurify from "dompurify"
import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ChevronDown, ChevronUp, ClipboardCopy, Download } from "lucide-react"
import { toast } from "@/lib/toast"
import { renderPortalOverviewHtml, renderPortalOverviewStandaloneHtml } from "@/lib/ps-docs/render-html"
import { portalOverviewToMarkdown } from "@/lib/ps-docs/export-markdown"
import { downloadBlob, slugify } from "@/lib/ps-docs/download-utils"
import { DEFAULT_DOC_OPTIONS, type DocOptions, type PortalOverviewSpec, type StyleConfig } from "@/lib/ps-docs/types"

interface PortalOverviewPreviewProps {
  overview: PortalOverviewSpec
  style: StyleConfig
  options?: DocOptions
}

/** Preview + export (docx/html/md/Google Docs) of the portal-level "Geral/Consultas/Scripts/
 *  Integrações/Segurança/Domínio/TOTVS" section — a separate document from any single processo
 *  seletivo's own documentation (rendered per-tab by `ProcessDocResult`). */
export function PortalOverviewPreview({ overview, style, options = DEFAULT_DOC_OPTIONS }: PortalOverviewPreviewProps) {
  const html = useMemo(() => renderPortalOverviewHtml(overview, style, options), [overview, style, options])
  // The portal document is long; it can be minimized so the processes list below is reachable.
  const [open, setOpen] = useState(true)

  async function handleDownloadDocx() {
    // The docx library is only downloaded when the user actually exports.
    const { buildPortalOverviewDocx } = await import("@/lib/ps-docs/export-docx")
    const blob = await buildPortalOverviewDocx(overview, style, options)
    downloadBlob(blob, `portal-${slugify(overview.geral.nome)}.docx`)
  }

  function handleDownloadMarkdown() {
    const markdown = portalOverviewToMarkdown(overview, options)
    downloadBlob(new Blob([markdown], { type: "text/markdown" }), `portal-${slugify(overview.geral.nome)}.md`)
  }

  function handleDownloadHtml() {
    downloadBlob(new Blob([renderPortalOverviewStandaloneHtml(overview, style, options)], { type: "text/html" }), `portal-${slugify(overview.geral.nome)}.html`)
  }

  async function handleCopyForGoogleDocs() {
    const markdown = portalOverviewToMarkdown(overview, options)
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([markdown], { type: "text/plain" }),
        }),
      ])
      toast.success("Copiado — cole diretamente no Google Docs")
    } catch {
      toast.error("Não foi possível copiar para a área de transferência")
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Documentação do portal{overview.geral.nome ? ` — ${overview.geral.nome}` : ""}</span>
        <div className="flex-1" />
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? <ChevronUp className="h-4 w-4 mr-2" /> : <ChevronDown className="h-4 w-4 mr-2" />}
          {open ? "Minimizar documentação" : "Expandir documentação"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={handleDownloadDocx}>
          <Download className="h-4 w-4 mr-2" /> Baixar .docx
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={handleDownloadHtml}>
          <Download className="h-4 w-4 mr-2" /> Baixar .html
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={handleDownloadMarkdown}>
          <Download className="h-4 w-4 mr-2" /> Baixar .md
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={handleCopyForGoogleDocs}>
          <ClipboardCopy className="h-4 w-4 mr-2" /> Copiar para Google Docs
        </Button>
      </div>
      <Card className={style.followAppTheme ? undefined : "doc-preview-light"} hidden={!open}>
        <CardContent className="pt-6">
          <div className="max-w-none" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />
        </CardContent>
      </Card>
    </div>
  )
}
