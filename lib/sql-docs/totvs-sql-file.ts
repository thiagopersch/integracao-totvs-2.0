/**
 * Reader for TOTVS RM "Consultas SQL" export files (`.TotvsSQL`). Browser-only (DOMParser,
 * DecompressionStream).
 *
 * The file is either plain SQL text or a gzip-compressed XML (`ArrayOfRMSImpExpDataItem`) where each
 * item carries a DataSet with `GCONSSQL` rows (CODSENTENCA, TITULO, SENTENCA). A diffgram may repeat
 * the same sentence (before/after), so rows are deduplicated by code, keeping the first with SQL.
 */

export interface TotvsSqlSentence {
  code: string
  title: string
  sql: string
}

const GZIP_MAGIC = [0x1f, 0x8b]

export function isTotvsSqlFileName(name: string) {
  return /\.totvssql$/i.test(name)
}

async function readText(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (bytes[0] === GZIP_MAGIC[0] && bytes[1] === GZIP_MAGIC[1]) {
    const stream = file.stream().pipeThrough(new DecompressionStream("gzip"))
    return new Response(stream).text()
  }
  return file.text()
}

function childText(el: Element, tag: string) {
  return el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? ""
}

function collectSentences(doc: Document, out: Map<string, TotvsSqlSentence>) {
  for (const row of Array.from(doc.getElementsByTagName("GCONSSQL"))) {
    const code = childText(row, "CODSENTENCA")
    const sql = row.getElementsByTagName("SENTENCA")[0]?.textContent ?? ""
    if (!code || !sql.trim() || out.has(code)) continue
    out.set(code, { code, title: childText(row, "TITULO"), sql: sql.replace(/\r\n/g, "\n").trim() })
  }
}

/**
 * Parses a `.TotvsSQL` file. Returns `null` when it is plain SQL (caller falls back to the file
 * name convention), otherwise every sentence found in it.
 */
export async function parseTotvsSqlFile(file: File): Promise<TotvsSqlSentence[] | null> {
  const text = await readText(file)
  const trimmed = text.trimStart()
  if (!trimmed.startsWith("<")) return null

  const parser = new DOMParser()
  const doc = parser.parseFromString(trimmed, "application/xml")
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Arquivo .TotvsSQL inválido (XML não reconhecido).")

  const out = new Map<string, TotvsSqlSentence>()
  collectSentences(doc, out)

  // Some exports embed the DataSet as escaped XML text inside an element; parse those too.
  if (out.size === 0) {
    for (const el of Array.from(doc.getElementsByTagName("*"))) {
      if (el.children.length === 0 && el.textContent?.includes("<GCONSSQL")) {
        collectSentences(parser.parseFromString(el.textContent, "application/xml"), out)
      }
    }
  }
  if (out.size === 0) throw new Error("Nenhuma consulta SQL encontrada no arquivo .TotvsSQL.")
  return [...out.values()]
}
