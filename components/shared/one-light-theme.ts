import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import type { Extension } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { tags as t } from "@lezer/highlight"

/** Atom "One Light", the light counterpart of `@codemirror/theme-one-dark`. */
const theme = EditorView.theme(
  {
    "&": { color: "#383a42", backgroundColor: "#fafafa" },
    ".cm-content": { caretColor: "#526fff" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#526fff" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "#e5e5e6" },
    ".cm-gutters": { backgroundColor: "#fafafa", color: "#9d9d9f", border: "none" },
    ".cm-activeLine": { backgroundColor: "#383a420a" },
    ".cm-activeLineGutter": { backgroundColor: "#f0f0f1" },
    ".cm-matchingBracket": { backgroundColor: "#e5e5e6" },
    ".cm-foldPlaceholder": { backgroundColor: "transparent", border: "none", color: "#696c77" },
    ".cm-panels": { backgroundColor: "#f0f0f1", color: "#383a42" },
    ".cm-searchMatch": { backgroundColor: "#f2dea8" },
  },
  { dark: false }
)

const highlight = HighlightStyle.define([
  { tag: t.comment, color: "#a0a1a7", fontStyle: "italic" },
  { tag: [t.keyword, t.modifier], color: "#a626a4" },
  { tag: [t.string, t.regexp, t.inserted], color: "#50a14f" },
  { tag: [t.number, t.bool, t.null, t.atom, t.attributeName], color: "#986801" },
  { tag: [t.propertyName, t.name, t.tagName, t.deleted], color: "#e45649" },
  { tag: [t.function(t.variableName), t.labelName], color: "#4078f2" },
  { tag: [t.typeName, t.className], color: "#c18401" },
  { tag: [t.operator, t.escape, t.url], color: "#0184bc" },
  { tag: [t.punctuation, t.separator, t.brace], color: "#383a42" },
  { tag: t.invalid, color: "#e45649" },
])

export const oneLight: Extension = [theme, syntaxHighlighting(highlight)]
