import { gzipSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { readSqlUpload } from "./read-sql-upload"

const xml = `<?xml version="1.0"?><NewDataSet><GCONSSQL diffgr:id="a"><CODSENTENCA>RB.PS.001</CODSENTENCA><TITULO>Cursos &amp; turmas</TITULO><SENTENCA>SELECT *&#xD;
FROM SCURSO WHERE CODCURSO &lt;&gt; 'X'</SENTENCA></GCONSSQL><GCONSSQL><CODSENTENCA>RB.PS.001</CODSENTENCA><SENTENCA>outra</SENTENCA></GCONSSQL></NewDataSet>`

describe("readSqlUpload", () => {
  it("reads every sentence of a gzip .TotvsSQL once", () => {
    expect(readSqlUpload("x.TotvsSQL", gzipSync(Buffer.from(xml)))).toEqual([
      { code: "RB.PS.001", title: "Cursos & turmas", sql: "SELECT *\nFROM SCURSO WHERE CODCURSO <> 'X'" },
    ])
  })

  it("uses the file name for a plain SQL file", () => {
    expect(readSqlUpload("RB.PS.002 - Modalidades.sql", Buffer.from("SELECT 1"))).toEqual([
      { code: "RB.PS.002", title: "Modalidades", sql: "SELECT 1" },
    ])
  })

  it("refuses an XML without sentences", () => {
    expect(() => readSqlUpload("y.TotvsSQL", Buffer.from("<a/>"))).toThrow("Nenhuma consulta SQL")
  })
})
