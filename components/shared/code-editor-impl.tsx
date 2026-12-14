"use client"

import { useEffect, useRef, useState } from "react"
import { EditorView, basicSetup } from "codemirror"
import { EditorState, type Extension } from "@codemirror/state"
import { oneDark } from "@codemirror/theme-one-dark"
import { oneLight } from "@/components/shared/one-light-theme"
import { linter } from "@codemirror/lint"
import { json, jsonParseLinter } from "@codemirror/lang-json"
import { xml } from "@codemirror/lang-xml"
import { sql, MSSQL } from "@codemirror/lang-sql"
import { html } from "@codemirror/lang-html"
import { css } from "@codemirror/lang-css"
import { javascript } from "@codemirror/lang-javascript"
import { php } from "@codemirror/lang-php"
import { format as formatSql } from "sql-formatter"
import { useAppTheme } from "@/hooks/use-app-theme"
import { cn } from "@/utils/cn"
import { formatXml } from "@/utils/xml"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { Copy, Wand2, Maximize2, Minimize2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { WithTooltip } from "@/components/shared/with-tooltip"

export type CodeEditorLanguage = "sql" | "html" | "css" | "javascript" | "php" | "json" | "xml"

/** Table/field names to feed `@codemirror/lang-sql`'s built-in schema autocomplete (suggests
 *  `TABLE.FIELD`) — e.g. from a TOTVS Data Server's parsed GetSchema response. */
export type SqlSchema = { tables: Record<string, string[]>; defaultTable?: string }

const FORMATTABLE_LANGUAGES = new Set<CodeEditorLanguage>(["json", "xml", "sql"])

function languageExtension(language: CodeEditorLanguage, sqlSchema?: SqlSchema): Extension {
  switch (language) {
    case "json":
      return [json(), linter(jsonParseLinter())]
    case "xml":
      return xml({ autoCloseTags: true })
    // TOTVS RM sentences run against SQL Server — MSSQL dialect gives the closest keyword set.
    case "sql":
      return sql({ dialect: MSSQL, schema: sqlSchema?.tables, defaultTable: sqlSchema?.defaultTable })
    case "html":
      return html()
    case "css":
      return css()
    case "javascript":
      return javascript()
    case "php":
      return php()
  }
}

export interface CodeEditorProps {
  value: string
  onChange?: (value: string) => void
  language: CodeEditorLanguage
  readOnly?: boolean
  /** Forces the editor to reinitialize its document from `value`, e.g. pass entity.id ?? "new". */
  resetKey?: string | number
  fullscreen?: boolean
  onFullscreenChange?: (fullscreen: boolean) => void
  toolbar?: boolean
  className?: string
  /** Applied to the outer wrapper — pass "flex-1 min-h-0 flex flex-col" to make the editor fill a flex parent instead of using a fixed `minHeight`. */
  containerClassName?: string
  minHeight?: string
  /** "auto" (default) follows the app's light/dark toggle; "dark" always renders One Dark Pro
   *  regardless of it; "one" follows the toggle with the One Light / One Dark pair. */
  theme?: "auto" | "dark" | "one"
  /** Wraps long lines instead of scrolling sideways. */
  wrap?: boolean
  /** language="sql" only — table/field names for autocomplete (`TABLE.FIELD`). May arrive after
   *  the editor is already mounted (e.g. once a GetSchema call resolves); pass a bumped `resetKey`
   *  alongside it if you also want the doc itself refreshed. */
  sqlSchema?: SqlSchema
}

export function CodeEditor({
  value,
  onChange,
  language,
  readOnly = false,
  resetKey,
  fullscreen = false,
  onFullscreenChange,
  toolbar = true,
  className,
  containerClassName,
  minHeight = "180px",
  theme = "auto",
  wrap = false,
  sqlSchema,
}: CodeEditorProps) {
  // The painted theme: with the toggle on "system", the chosen mode says nothing about light or dark.
  const { resolvedTheme: appTheme } = useAppTheme()
  const [editorEl, setEditorEl] = useState<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  // Stable string form so a same-shaped-but-new sqlSchema object (e.g. re-derived on every render)
  // doesn't force the editor to rebuild its EditorState on every keystroke.
  const sqlSchemaKey = sqlSchema ? JSON.stringify(sqlSchema) : ""

  useEffect(() => {
    if (!editorEl) return
    const isDark = theme === "dark" || appTheme === "dark"

    const extensions: Extension[] = [basicSetup, languageExtension(language, sqlSchema), isDark ? oneDark : theme === "one" ? oneLight : [], wrap ? EditorView.lineWrapping : []]
    if (readOnly) {
      extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false))
    } else if (onChange) {
      extensions.push(
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(update.state.doc.toString())
        })
      )
    }

    const state = EditorState.create({ doc: value, extensions })

    if (viewRef.current) viewRef.current.destroy()
    viewRef.current = new EditorView({ state, parent: editorEl })

    return () => {
      viewRef.current?.destroy()
      viewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorEl, resetKey, language, readOnly, theme, appTheme, sqlSchemaKey, wrap])

  useEffect(() => {
    requestAnimationFrame(() => viewRef.current?.requestMeasure())
  }, [fullscreen])

  function handleFormat() {
    const view = viewRef.current
    if (!view || !FORMATTABLE_LANGUAGES.has(language)) return
    const current = view.state.doc.toString()
    try {
      const formatted =
        language === "json"
          ? JSON.stringify(JSON.parse(current), null, 2)
          : language === "sql"
            ? formatSql(current, { language: "tsql" })
            : formatXml(current)
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: formatted } })
      onChange?.(formatted)
    } catch {
      toast.error("Conteúdo inválido, não foi possível formatar")
    }
  }

  function handleCopy() {
    const view = viewRef.current
    if (!view) return
    navigator.clipboard.writeText(view.state.doc.toString())
    toast.success("Conteúdo copiado")
  }

  return (
    <div className={cn("space-y-1", containerClassName)}>
      {toolbar && (
        <div className="flex items-center justify-between">
          <Badge variant="outline" className="uppercase text-[10px]">{language}</Badge>
          <div className="flex items-center gap-1">
            {FORMATTABLE_LANGUAGES.has(language) && !readOnly && (
              <WithTooltip label="Formatar">
                <Button type="button" variant="ghost" size="sm" onClick={handleFormat} aria-label="Formatar">
                  <Wand2 className="h-4 w-4" />
                </Button>
              </WithTooltip>
            )}
            <WithTooltip label="Copiar">
              <Button type="button" variant="ghost" size="sm" onClick={handleCopy} aria-label="Copiar">
                <Copy className="h-4 w-4" />
              </Button>
            </WithTooltip>
            {onFullscreenChange && (
              <WithTooltip label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onFullscreenChange(!fullscreen)}
                  aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
                >
                  {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </Button>
              </WithTooltip>
            )}
          </div>
        </div>
      )}
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <div
              ref={setEditorEl}
              className={cn(
                "w-full rounded-lg border border-input overflow-hidden text-sm [&_.cm-editor.cm-focused]:outline-none [&_.cm-editor]:h-full [&_.cm-editor]:min-h-(--code-editor-min-h)",
                className
              )}
              style={{ minHeight, "--code-editor-min-h": minHeight } as React.CSSProperties}
            />
          }
        />
        <ContextMenuContent>
          {FORMATTABLE_LANGUAGES.has(language) && !readOnly && (
            <ContextMenuItem onClick={handleFormat}>
              <Wand2 className="h-4 w-4" /> Formatar
            </ContextMenuItem>
          )}
          <ContextMenuItem onClick={handleCopy}>
            <Copy className="h-4 w-4" /> Copiar
          </ContextMenuItem>
          {onFullscreenChange && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => onFullscreenChange(!fullscreen)}>
                {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                {fullscreen ? "Sair da tela cheia" : "Tela cheia"}
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
    </div>
  )
}
