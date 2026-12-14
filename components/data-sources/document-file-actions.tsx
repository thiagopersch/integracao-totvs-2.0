"use client"

import { useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import { FileDown, FileUp, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { documentImageIds, walkDocument, type DocNode } from "@/lib/data-sources/document"
import type { ExportImage } from "@/lib/data-sources/export-docx"
import { downloadBlob, slugify } from "@/lib/ps-docs/download-utils"
import type { CodeStyle } from "@/lib/ps-docs/types"
import { toast } from "@/lib/toast"
import { readAsDataUrl } from "./use-image-adoption"

const MAX_DOCX_BYTES = 30 * 1024 * 1024

function imageSources(doc: DocNode) {
  const sources = new Set<string>()
  walkDocument(doc, (node) => {
    if (node.type === "image") sources.add(String(node.attrs?.src))
  })
  return [...sources]
}

async function fetchImage(src: string): Promise<Blob> {
  const response = await fetch(src)
  if (!response.ok) throw new Error("Não foi possível ler uma das imagens")
  return response.blob()
}

/** Word doesn't read WebP (how uploads are stored): those become PNG. */
async function toDocxImage(blob: Blob): Promise<ExportImage> {
  const bitmap = await createImageBitmap(blob)
  const { width, height } = bitmap
  const native = blob.type === "image/png" ? "png" : blob.type === "image/jpeg" ? "jpg" : blob.type === "image/gif" ? "gif" : null
  let output = blob
  if (!native) {
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0)
    output = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((png) => (png ? resolve(png) : reject(new Error("Não foi possível converter uma imagem"))), "image/png")
    )
  }
  bitmap.close()
  return { data: new Uint8Array(await output.arrayBuffer()), type: native ?? "png", width, height }
}

/** Prints an HTML page from a hidden frame; "Salvar como PDF" is a destination of the print dialog. */
function printHtml(html: string) {
  const frame = document.createElement("iframe")
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"
  frame.onload = async () => {
    const target = frame.contentWindow!
    await target.document.fonts.ready
    await Promise.all([...target.document.images].map((image) => image.decode().catch(() => undefined)))
    target.onafterprint = () => frame.remove()
    target.focus()
    target.print()
  }
  frame.srcdoc = html
  document.body.appendChild(frame)
}

export function DocumentFileActions({ editor, dataSourceId, title, category, canImport }: {
  editor: Editor
  dataSourceId: string
  title: string
  category: string
  canImport: boolean
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<"import" | "export" | null>(null)
  const [pendingFile, setPendingFile] = useState<File | null>(null)

  async function importDocx(file: File) {
    setBusy("import")
    try {
      if (file.size > MAX_DOCX_BYTES) throw new Error("Arquivo maior que 30MB")
      const { default: mammoth } = await import("mammoth")
      // Images come as data: URIs; the editor uploads each one right after (useImageAdoption).
      const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
      if (!value.trim()) throw new Error("O arquivo não tem texto nem imagens")
      editor.commands.setContent(value, { emitUpdate: true })
      toast.success("Arquivo importado. Revise e salve.")
    } catch (error) {
      toast.error(`Não foi possível importar: ${(error as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  function chooseFile(file: File | undefined) {
    if (!file) return
    if (editor.isEmpty) void importDocx(file)
    else setPendingFile(file)
  }

  async function exportAs(kind: "docx" | "pdf", codeStyle: CodeStyle) {
    const doc = editor.getJSON() as DocNode
    setBusy("export")
    try {
      const sources = imageSources(doc)
      if (documentImageIds(doc, dataSourceId).length < sources.length) throw new Error("Aguarde o envio das imagens")
      if (kind === "docx") {
        const images = new Map(await Promise.all(sources.map(async (src) => [src, await toDocxImage(await fetchImage(src))] as const)))
        const { buildDocumentDocx } = await import("@/lib/data-sources/export-docx")
        downloadBlob(await buildDocumentDocx(title, doc, images, codeStyle), `${slugify(title) || "documento"}.docx`)
      } else {
        const images = new Map(await Promise.all(sources.map(async (src) => [src, await readAsDataUrl(await fetchImage(src))] as const)))
        const { buildDocumentHtml } = await import("@/lib/data-sources/export-html")
        printHtml(buildDocumentHtml(title, category, doc, images, codeStyle))
      }
    } catch (error) {
      toast.error(`Não foi possível exportar: ${(error as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const items: { label: string; kind: "docx" | "pdf"; codeStyle: CodeStyle }[] = [
    { label: "Word (.docx)", kind: "docx", codeStyle: "claro" },
    { label: "PDF", kind: "pdf", codeStyle: "claro" },
    { label: "Word com código escuro", kind: "docx", codeStyle: "escuro" },
    { label: "PDF com código escuro", kind: "pdf", codeStyle: "escuro" },
  ]

  return (
    <>
      {canImport && (
        <>
          <Button variant="outline" disabled={!!busy} onClick={() => fileInput.current?.click()}>
            {busy === "import" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
            Importar Word
          </Button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => {
              chooseFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="outline" disabled={!!busy}>
              {busy === "export" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
              Exportar
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          {items.map((item) => (
            <DropdownMenuItem key={item.label} onClick={() => void exportAs(item.kind, item.codeStyle)}>
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={!!pendingFile}
        onOpenChange={(open) => !open && setPendingFile(null)}
        title="Substituir o documento?"
        description="O conteúdo do arquivo entra no lugar do texto atual. Nada é gravado até você salvar."
        confirmLabel="Importar"
        onConfirm={() => {
          if (pendingFile) void importDocx(pendingFile)
          setPendingFile(null)
        }}
      />
    </>
  )
}
