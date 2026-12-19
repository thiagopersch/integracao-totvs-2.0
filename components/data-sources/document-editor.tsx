"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { EditorContent, useEditor, type Editor } from "@tiptap/react"
import { ArrowLeft, Loader2, Save } from "lucide-react"
import { saveDataSourceDocument } from "@/actions/admin/data-source-documents"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { IMAGE_TYPES, imageIdFromSrc, type DocNode } from "@/lib/data-sources/document"
import { documentExtensions } from "@/lib/data-sources/document-extensions"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import { DocumentFileActions } from "./document-file-actions"
import { DocumentToolbar } from "./document-toolbar"
import { readAsDataUrl, useImageAdoption } from "./use-image-adoption"
import styles from "./document.module.css"

interface DocumentEditorProps {
  id: string
  title: string
  category: string
  content: DocNode
  version: number
  canEdit: boolean
}

/**
 * Warns before the text is lost: closing/reloading the tab (browser prompt) and clicking a link
 * inside the app (the app's "Descartar alterações?" dialog). Returns the dialog to render.
 */
function useUnsavedWarning(dirty: boolean, onDiscard: () => void) {
  const router = useRouter()
  const { guard, confirm } = useLeaveGuard(dirty, { onDiscard })
  useEffect(() => {
    if (!dirty) return
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const anchor = (e.target as HTMLElement).closest?.("a[href]")
      // Links inside the text don't navigate while editing.
      if (!anchor || anchor.closest(".ProseMirror") || anchor.getAttribute("target") === "_blank") return
      const href = anchor.getAttribute("href")
      if (!href || href.startsWith("#")) return
      e.preventDefault()
      e.stopPropagation()
      guard(() => router.push(href))
    }
    document.addEventListener("click", click, true)
    return () => document.removeEventListener("click", click, true)
  }, [dirty, guard, router])
  return confirm
}

export function DocumentEditor({ id, title, category, content, version: loadedVersion, canEdit }: DocumentEditorProps) {
  const version = useRef(loadedVersion)
  // What the server has (the loaded text, then whatever was last saved): where "Descartar" goes back to.
  const savedDoc = useRef<DocNode>(content)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [transcribing, setTranscribing] = useState(0)
  const editorRef = useRef<Editor | null>(null)

  const insertFiles = useCallback(async (files: File[], position?: number) => {
    const images = files.filter((file) => IMAGE_TYPES.includes(file.type))
    if (images.length < files.length) toast.error("Só imagens PNG, JPEG, WEBP ou GIF podem ser inseridas")
    for (const file of images) {
      const src = await readAsDataUrl(file)
      const node = { type: "image", attrs: { src } }
      const chain = editorRef.current?.chain().focus()
      if (position === undefined) chain?.insertContent(node).run()
      else chain?.insertContentAt(position, node).run()
    }
  }, [])

  const editor = useEditor({
    extensions: documentExtensions(),
    content,
    editable: canEdit,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: styles.content, "aria-label": "Texto do documento" },
      // A copied screenshot comes as a file only; text copied from Word also carries HTML, which wins.
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])]
        if (!files.length || event.clipboardData?.getData("text/html")) return false
        void insertFiles(files)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files ?? [])]
        if (moved || !files.length) return false
        event.preventDefault()
        void insertFiles(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos)
        return true
      },
    },
    onUpdate: () => setDirty(true),
  })
  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  const uploading = useImageAdoption(editor, id)
  // Discarding goes back to the last saved text: Next keeps the page alive after we leave it.
  const leaveConfirm = useUnsavedWarning(dirty && !saving, () => {
    editor?.commands.setContent(savedDoc.current, { emitUpdate: false })
    setDirty(false)
  })

  const transcribe = useCallback(
    async (count: number) => {
      setTranscribing(count)
      try {
        const response = await fetch(`/api/data-sources/${id}/sync`, { method: "POST" })
        const result = (await response.json().catch(() => null)) as { success?: boolean; error?: string } | null
        if (result?.success) toast.success("Imagens transcritas: o assistente já as encontra")
        else toast.error(result?.error || "Erro ao transcrever as imagens")
      } catch {
        toast.error("Erro ao transcrever as imagens")
      } finally {
        setTranscribing(0)
      }
    },
    [id]
  )

  const save = useCallback(async () => {
    if (!editor || saving) return
    // A plain copy: ProseMirror's attribute objects have no prototype, which a Server Action can't receive.
    const json = JSON.parse(JSON.stringify(editor.getJSON())) as DocNode
    let pending = false
    editor.state.doc.descendants((node) => {
      if (node.type.name === "image" && !imageIdFromSrc(node.attrs.src, id)) pending = true
    })
    if (pending) {
      toast.error("Aguarde o envio das imagens para salvar")
      return
    }
    setSaving(true)
    const before = editor.state.doc
    try {
      const result = await saveDataSourceDocument(id, json, version.current)
      if (!result.success) {
        toast.error(result.error)
        return
      }
      version.current = result.version
      savedDoc.current = json
      // Text typed while saving stays marked as unsaved.
      if (editor.state.doc.eq(before)) setDirty(false)
      toast.success("Documento salvo")
      if (result.pendingImages) void transcribe(result.pendingImages)
    } catch {
      toast.error("Erro ao salvar o documento")
    } finally {
      setSaving(false)
    }
  }, [editor, saving, id, transcribe])

  useEffect(() => {
    if (!canEdit) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [canEdit, save])

  const status = uploading
    ? `Enviando ${uploading} imagem(ns)…`
    : transcribing
      ? `A IA está lendo ${transcribing} imagem(ns)…`
      : dirty
        ? "Alterações não salvas"
        : ""

  return (
    <>
      <PageHeader title={title} description={`${category} · Documento consultado pelo assistente de IA`}>
        <Button variant="outline" render={<Link href="/totvs/data-sources" />} nativeButton={false}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
        </Button>
        {editor && (
          <DocumentFileActions
            editor={editor}
            dataSourceId={id}
            title={title}
            category={category}
            canImport={canEdit}
          />
        )}
        {canEdit && (
          <Button onClick={() => void save()} disabled={saving || uploading > 0 || !dirty}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Salvar
          </Button>
        )}
      </PageHeader>

      <div className="mx-auto w-full max-w-4xl">
        {editor && canEdit && <DocumentToolbar editor={editor} onFiles={(files) => void insertFiles(files)} />}
        <p aria-live="polite" className="min-h-5 py-0.5 text-right text-xs text-muted-foreground">
          {status}
        </p>
        <div className={cn("rounded-md border shadow-sm", styles.sheet)}>
          <EditorContent editor={editor} />
        </div>
      </div>
      {leaveConfirm}
    </>
  )
}
