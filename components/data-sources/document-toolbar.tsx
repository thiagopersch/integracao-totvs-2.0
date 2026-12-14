"use client"

import { useRef } from "react"
import { useEditorState, type Editor } from "@tiptap/react"
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Code, Columns3, Highlighter, ImagePlus, Italic,
  Link as LinkIcon, List, ListOrdered, Minus, Quote, Redo2, Rows3, SquareCode, Strikethrough, Table, Trash2,
  Underline as UnderlineIcon, Undo2, Unlink,
} from "lucide-react"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Input } from "@/components/ui/input"
import { IMAGE_TYPES, IMAGE_WIDTHS, isSafeHref } from "@/lib/data-sources/document"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

function Tool({ title, active, disabled, onClick, children }: {
  title: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <WithTooltip label={title}>
      <button
        type="button"
        aria-label={title}
        aria-pressed={active}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={cn(
          "inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40",
          active && "bg-accent text-foreground"
        )}
      >
        {children}
      </button>
    </WithTooltip>
  )
}

const Divider = () => <span className="mx-1 h-5 w-px bg-border" />
const ICON = "h-4 w-4"

export function DocumentToolbar({ editor, onFiles }: { editor: Editor; onFiles: (files: File[]) => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      level: ([1, 2, 3] as const).find((level) => e.isActive("heading", { level })) ?? 0,
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      highlight: e.isActive("highlight"),
      color: (e.getAttributes("textStyle").color as string | undefined) ?? "#171717",
      align: (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      link: e.isActive("link"),
      table: e.isActive("table"),
      image: e.isActive("image"),
      imageAttrs: e.getAttributes("image") as { alt?: string; width?: number; align?: string },
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  })

  const chain = () => editor.chain().focus()
  const setImage = (attrs: Record<string, unknown>) => editor.chain().updateAttributes("image", attrs).run()

  function setLink() {
    const previous = (editor.getAttributes("link").href as string | undefined) ?? ""
    const url = window.prompt("Endereço do link (https://…):", previous)?.trim()
    if (url === undefined) return
    if (!url) chain().extendMarkRange("link").unsetLink().run()
    else if (!isSafeHref(url)) toast.error("Use um endereço que comece com https://, http:// ou mailto:")
    else chain().extendMarkRange("link").setLink({ href: url }).run()
  }

  return (
    <div className="sticky top-0 z-10 flex flex-col gap-1 rounded-t-md border bg-popover p-1">
      <div className="flex flex-wrap items-center gap-0.5">
        <Tool title="Desfazer" disabled={!state.canUndo} onClick={() => chain().undo().run()}><Undo2 className={ICON} /></Tool>
        <Tool title="Refazer" disabled={!state.canRedo} onClick={() => chain().redo().run()}><Redo2 className={ICON} /></Tool>
        <Divider />
        <select
          aria-label="Estilo do parágrafo"
          className="h-8 rounded-md border bg-background px-2 text-sm"
          value={state.level}
          onChange={(e) => {
            const level = Number(e.target.value) as 0 | 1 | 2 | 3
            if (level) chain().setHeading({ level }).run()
            else chain().setParagraph().run()
          }}
        >
          <option value={0}>Texto normal</option>
          <option value={1}>Título 1</option>
          <option value={2}>Título 2</option>
          <option value={3}>Título 3</option>
        </select>
        <Divider />
        <Tool title="Negrito" active={state.bold} onClick={() => chain().toggleBold().run()}><Bold className={ICON} /></Tool>
        <Tool title="Itálico" active={state.italic} onClick={() => chain().toggleItalic().run()}><Italic className={ICON} /></Tool>
        <Tool title="Sublinhado" active={state.underline} onClick={() => chain().toggleUnderline().run()}><UnderlineIcon className={ICON} /></Tool>
        <Tool title="Tachado" active={state.strike} onClick={() => chain().toggleStrike().run()}><Strikethrough className={ICON} /></Tool>
        <Tool title="Marca-texto" active={state.highlight} onClick={() => chain().toggleHighlight({ color: "#fef08a" }).run()}><Highlighter className={ICON} /></Tool>
        <label title="Cor do texto" className="relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md hover:bg-accent">
          <span className="h-4 w-4 rounded-sm border" style={{ backgroundColor: state.color }} />
          <input
            type="color"
            aria-label="Cor do texto"
            className="absolute inset-0 cursor-pointer opacity-0"
            value={state.color.startsWith("#") ? state.color : "#171717"}
            onChange={(e) => chain().setColor(e.target.value).run()}
          />
        </label>
        <Tool title="Código no texto" active={state.code} onClick={() => chain().toggleCode().run()}><Code className={ICON} /></Tool>
        <Divider />
        <Tool title="Alinhar à esquerda" active={state.align === "left"} onClick={() => chain().setTextAlign("left").run()}><AlignLeft className={ICON} /></Tool>
        <Tool title="Centralizar" active={state.align === "center"} onClick={() => chain().setTextAlign("center").run()}><AlignCenter className={ICON} /></Tool>
        <Tool title="Alinhar à direita" active={state.align === "right"} onClick={() => chain().setTextAlign("right").run()}><AlignRight className={ICON} /></Tool>
        <Tool title="Justificar" active={state.align === "justify"} onClick={() => chain().setTextAlign("justify").run()}><AlignJustify className={ICON} /></Tool>
        <Divider />
        <Tool title="Lista" active={state.bullet} onClick={() => chain().toggleBulletList().run()}><List className={ICON} /></Tool>
        <Tool title="Lista numerada" active={state.ordered} onClick={() => chain().toggleOrderedList().run()}><ListOrdered className={ICON} /></Tool>
        <Tool title="Citação" active={state.quote} onClick={() => chain().toggleBlockquote().run()}><Quote className={ICON} /></Tool>
        <Tool title="Bloco de código" active={state.codeBlock} onClick={() => chain().toggleCodeBlock().run()}><SquareCode className={ICON} /></Tool>
        <Tool title="Linha divisória" onClick={() => chain().setHorizontalRule().run()}><Minus className={ICON} /></Tool>
        <Divider />
        <Tool title="Link" active={state.link} onClick={setLink}><LinkIcon className={ICON} /></Tool>
        {state.link && <Tool title="Remover link" onClick={() => chain().extendMarkRange("link").unsetLink().run()}><Unlink className={ICON} /></Tool>}
        <Tool title="Inserir imagem" onClick={() => fileInput.current?.click()}><ImagePlus className={ICON} /></Tool>
        <Tool title="Inserir tabela" onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table className={ICON} /></Tool>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={IMAGE_TYPES.join(",")}
          onChange={(e) => {
            onFiles([...(e.target.files ?? [])])
            e.target.value = ""
          }}
        />
      </div>

      {state.table && (
        <div className="flex flex-wrap items-center gap-0.5 border-t pt-1 text-xs">
          <span className="px-1 text-muted-foreground">Tabela:</span>
          <Tool title="Inserir linha abaixo" onClick={() => chain().addRowAfter().run()}><Rows3 className={ICON} />+</Tool>
          <Tool title="Excluir linha" onClick={() => chain().deleteRow().run()}><Rows3 className={ICON} />−</Tool>
          <Tool title="Inserir coluna à direita" onClick={() => chain().addColumnAfter().run()}><Columns3 className={ICON} />+</Tool>
          <Tool title="Excluir coluna" onClick={() => chain().deleteColumn().run()}><Columns3 className={ICON} />−</Tool>
          <Tool title="Mesclar ou dividir células" onClick={() => chain().mergeOrSplit().run()}>Mesclar</Tool>
          <Tool title="Excluir tabela" onClick={() => chain().deleteTable().run()}><Trash2 className={ICON} /></Tool>
        </div>
      )}

      {state.image && (
        <div className="flex flex-wrap items-center gap-1 border-t pt-1 text-xs">
          <span className="px-1 text-muted-foreground">Imagem:</span>
          {IMAGE_WIDTHS.map((width) => (
            <Tool key={width} title={`Largura de ${width}%`} active={state.imageAttrs.width === width} onClick={() => setImage({ width })}>
              {width}%
            </Tool>
          ))}
          <Divider />
          <Tool title="Imagem à esquerda" active={!state.imageAttrs.align || state.imageAttrs.align === "left"} onClick={() => setImage({ align: "left" })}><AlignLeft className={ICON} /></Tool>
          <Tool title="Imagem centralizada" active={state.imageAttrs.align === "center"} onClick={() => setImage({ align: "center" })}><AlignCenter className={ICON} /></Tool>
          <Tool title="Imagem à direita" active={state.imageAttrs.align === "right"} onClick={() => setImage({ align: "right" })}><AlignRight className={ICON} /></Tool>
          <Input
            aria-label="Legenda da imagem"
            placeholder="Legenda (o assistente também busca por ela)"
            className="h-8 min-w-48 flex-1"
            maxLength={500}
            value={state.imageAttrs.alt ?? ""}
            onChange={(e) => setImage({ alt: e.target.value })}
          />
        </div>
      )}
    </div>
  )
}
