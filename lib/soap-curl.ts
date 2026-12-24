const quote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`

/** The call as a cURL command, for support. The credentials are placeholders: they never leave the server. */
export function soapCurl(url: string, soapAction: string, envelope: string): string {
  return [
    `curl ${quote(url)}`,
    `-u 'USUARIO:SENHA'`,
    `-H 'Content-Type: text/xml; charset=utf-8'`,
    `-H ${quote(`SOAPAction: ${soapAction}`)}`,
    `--data-binary ${quote(envelope)}`,
  ].join(" \\\n  ")
}

/** Several result tables as one sheet: a "Tabela" column and the union of the columns. */
export function tablesAsSheet(tables: { name: string; columns: string[]; rows: Record<string, string>[] }[]) {
  const columns = [...new Set(tables.flatMap((t) => t.columns))]
  const many = tables.length > 1
  return {
    headers: many ? ["Tabela", ...columns] : columns,
    rows: tables.flatMap((t) => t.rows.map((row) => [...(many ? [t.name] : []), ...columns.map((c) => row[c] ?? "")])),
  }
}
