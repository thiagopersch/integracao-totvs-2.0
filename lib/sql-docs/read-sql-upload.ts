import { gunzipSync } from "node:zlib"
import { codeAndTitleFromFileName } from "@/components/sql-docs/types"

/**
 * Server counterpart of `readSqlFile` for the mobile app, which has no DOMParser: a `.TotvsSQL`
 * export (gzip XML) yields one query per sentence, a plain file follows "CODE - Title.sql".
 */
const MAX_UNZIPPED = 20 * 1024 * 1024

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }
const decode = (text: string) => {
  const cdata = text.match(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/)
  if (cdata) return cdata[1]
  return text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (match, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? match
    const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    return code <= 0x10ffff ? String.fromCodePoint(code) : match
  })
}

const child = (row: string, tag: string) =>
  decode(row.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? "")

type Sentence = { code: string; title: string; sql: string }

function collect(xml: string, out: Map<string, Sentence>) {
  for (const match of xml.matchAll(/<GCONSSQL(?:\s[^>]*)?>([\s\S]*?)<\/GCONSSQL>/g)) {
    const code = child(match[1], "CODSENTENCA").trim()
    const sql = child(match[1], "SENTENCA")
    if (!code || !sql.trim() || out.has(code)) continue
    out.set(code, { code, title: child(match[1], "TITULO").trim(), sql: sql.replace(/\r\n/g, "\n").trim() })
  }
}

export function readSqlUpload(fileName: string, bytes: Buffer): Sentence[] {
  const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b
  const text = (gzip ? gunzipSync(bytes, { maxOutputLength: MAX_UNZIPPED }) : bytes).toString("utf8").replace(/^﻿/, "")
  const trimmed = text.trimStart()
  if (!trimmed.startsWith("<")) return [{ sql: text, ...codeAndTitleFromFileName(fileName) }]

  const out = new Map<string, Sentence>()
  collect(trimmed, out)
  // Some exports embed the DataSet as escaped XML text inside an element.
  if (out.size === 0 && trimmed.includes("&lt;GCONSSQL")) collect(decode(trimmed), out)
  if (out.size === 0) throw new Error("Nenhuma consulta SQL encontrada no arquivo .TotvsSQL.")
  return [...out.values()]
}
