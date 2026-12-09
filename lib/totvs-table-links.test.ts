import { describe, expect, it } from "vitest"
import {
  resolveLink,
  tableLinkFieldsProblem,
  parseTableLinkKey,
  parseTableLinksFile,
  tableLinkCsvHeader,
  tableLinkCsvLines,
  tableLinkKey,
} from "./totvs-table-links"

const enc = (s: string) => new TextEncoder().encode(s)

describe("parseTableLinksFile", () => {
  it("reads the GLINKSREL layout, normalizes, skips incomplete rows and dedupes", () => {
    const csv = [
      "MASTERTABLE,CHILDTABLE,MASTERFIELD,CHILDFIELD",
      'aabonfun, aparfun ,"codcoligada, chapa","CODCOLIGADA,CHAPA"',
      "AABONFUN,PFUNC,CODCOLIGADA,CODCOLIGADA",
      "AABONFUN,PFUNC,CODCOLIGADA,CODCOLIGADA",
      ",BOPCAO,CODIGO,CODIDIOMA",
      "A|B,C,X,Y",
      "T1,T2,F1,",
    ].join("\n")
    const r = parseTableLinksFile(enc(csv))
    expect(r.read).toBe(6)
    expect(r.skipped).toBe(3)
    expect(r.rows).toEqual([
      {
        masterTable: "AABONFUN",
        childTable: "APARFUN",
        masterField: "CODCOLIGADA,CHAPA",
        childField: "CODCOLIGADA,CHAPA",
      },
      { masterTable: "AABONFUN", childTable: "PFUNC", masterField: "CODCOLIGADA", childField: "CODCOLIGADA" },
    ])
  })

  it("keeps rows that differ only by the child field (the whole row is the key)", () => {
    const csv = "MASTERTABLE,CHILDTABLE,MASTERFIELD,CHILDFIELD\nA,B,X,Y1\nA,B,X,Y2\n"
    expect(parseTableLinksFile(enc(csv)).rows).toHaveLength(2)
  })

  it("round-trips through the CSV export", () => {
    const rows = [
      { masterTable: "A", childTable: "B", masterField: "CODCOLIGADA,CHAPA", childField: "CODCOLIGADA,CHAPA" },
    ]
    expect(parseTableLinksFile(enc(tableLinkCsvHeader() + tableLinkCsvLines(rows))).rows).toEqual(rows)
  })
})

describe("joins (SQL de perfis do TBC)", () => {
  const links = [
    {
      masterTable: "GPERMIS",
      childTable: "GUSRPERFIL",
      masterField: "CODUSUARIO,CODCOLIGADA,CODSISTEMA",
      childField: "CODUSUARIO,CODCOLIGADA,CODSISTEMA",
    },
    {
      masterTable: "GPERFIL",
      childTable: "GUSRPERFIL",
      masterField: "CODCOLIGADA,CODSISTEMA,CODPERFIL",
      childField: "CODCOLIGADA,CODSISTEMA,CODPERFIL",
    },
  ]

  it("pairs fields by position and flags unequal lists", () => {
    expect(tableLinkFieldsProblem({ masterField: "A,B", childField: "X,Y" })).toBeNull()
    expect(tableLinkFieldsProblem({ masterField: "A,B", childField: "X" })).toMatch(/2 campo/)
    expect(tableLinkFieldsProblem({ masterField: "A,A", childField: "X,Y" })).toMatch(/repetido/)
  })

  it("skips rows whose field lists don't pair up when reading a file", () => {
    const csv = 'MASTERTABLE,CHILDTABLE,MASTERFIELD,CHILDFIELD\nA,B,"X,Y",Z\nA,B,X,Z\n'
    const r = parseTableLinksFile(enc(csv))
    expect(r.skipped).toBe(1)
    expect(r.rows).toHaveLength(1)
  })

  it("builds the ON of the example SQL, whichever direction is registered", () => {
    expect(resolveLink(links, { table: "GPERMIS", alias: "G" }, { table: "GUSRPERFIL", alias: "U" })?.on).toBe(
      "U.CODUSUARIO = G.CODUSUARIO AND U.CODCOLIGADA = G.CODCOLIGADA AND U.CODSISTEMA = G.CODSISTEMA"
    )
    // GUSRPERFIL is the child of the registered link; asking with GPERFIL second swaps the aliases.
    expect(resolveLink(links, { table: "GUSRPERFIL", alias: "U" }, { table: "GPERFIL", alias: "P" })?.on).toBe(
      "U.CODCOLIGADA = P.CODCOLIGADA AND U.CODSISTEMA = P.CODSISTEMA AND U.CODPERFIL = P.CODPERFIL"
    )
    expect(resolveLink(links, { table: "GPERMIS", alias: "G" }, { table: "GPERFIL", alias: "P" })).toBeNull()
  })
})

describe("table link keys", () => {
  it("encodes and decodes the four-part key", () => {
    const row = { masterTable: "A", childTable: "B", masterField: "X,Y", childField: "Z" }
    expect(parseTableLinkKey(tableLinkKey(row))).toEqual(row)
    expect(parseTableLinkKey("A|B|X")).toBeNull()
    expect(parseTableLinkKey("A||X|Y")).toBeNull()
  })
})
