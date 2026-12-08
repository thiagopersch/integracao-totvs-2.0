"use client"

import { DocPreviewHtml } from "@/components/ps-docs/doc-preview-html"
import { useMemo } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { docPreviewHtml } from "@/lib/ps-docs/doc-exports"
import { DEFAULT_DOC_OPTIONS, type DocOptions, type DocumentacaoPS, type StyleConfig } from "@/lib/ps-docs/types"

interface PsDocPreviewProps {
  model: DocumentacaoPS
  style: StyleConfig
  options?: DocOptions
}

export function PsDocPreview({ model, style, options = DEFAULT_DOC_OPTIONS }: PsDocPreviewProps) {
  const html = useMemo(() => docPreviewHtml(model, style, options), [model, style, options])

  return (
    <Card className={style.followAppTheme ? undefined : "doc-preview-light"}>
      <CardContent className="pt-6">
        <DocPreviewHtml html={html} />
      </CardContent>
    </Card>
  )
}
