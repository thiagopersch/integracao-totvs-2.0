import { describe, expect, it } from "vitest"
import { buildProfilesSql, missingDictionaryColumns } from "./sql-builder"
import { suggestNextSentenceCode, sentenceCodeProblem } from "./sentence-code"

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

describe("buildProfilesSql", () => {
  it("builds the reference SQL from the registered links", () => {
    expect(buildProfilesSql(links)).toEqual({
      ok: true,
      sql: `SELECT G.CODCOLIGADA,
       G.CODSISTEMA,
       G.SUPERVISOR,
       U.CODPERFIL,
       P.NOME AS NOMEPERFIL
  FROM GPERMIS G
  LEFT JOIN GUSRPERFIL U
    ON U.CODUSUARIO = G.CODUSUARIO
   AND U.CODCOLIGADA = G.CODCOLIGADA
   AND U.CODSISTEMA = G.CODSISTEMA
  LEFT JOIN GPERFIL P
    ON U.CODCOLIGADA = P.CODCOLIGADA
   AND U.CODSISTEMA = P.CODSISTEMA
   AND U.CODPERFIL = P.CODPERFIL
 WHERE G.CODUSUARIO = :CODUSUARIO
 ORDER BY G.CODSISTEMA, G.CODCOLIGADA, U.CODPERFIL`,
    })
  })

  it("names the table pairs without a registered link", () => {
    expect(buildProfilesSql([links[0]])).toEqual({ ok: false, missingLinks: ["GUSRPERFIL ↔ GPERFIL"] })
    expect(buildProfilesSql([])).toEqual({ ok: false, missingLinks: ["GPERMIS ↔ GUSRPERFIL", "GUSRPERFIL ↔ GPERFIL"] })
  })

  it("reports columns the dictionary lacks, ignoring tables it doesn't have", () => {
    const dictionary = [
      { table: "GPERMIS", columns: [{ column: "CODUSUARIO" }, { column: "CODCOLIGADA" }, { column: "CODSISTEMA" }] },
    ]
    expect(missingDictionaryColumns(dictionary, links)).toEqual(["GPERMIS.SUPERVISOR"])
  })
})

describe("sentence code", () => {
  it("suggests the next number of the RB.PS.IM sequence", () => {
    expect(suggestNextSentenceCode(["RB.PS.IM.058", "RB.PS.IM.059", "RB.PS.IM.999", "RB.PS.IM.RSP", "X.1"])).toBe(
      "RB.PS.IM.060"
    )
    expect(suggestNextSentenceCode(["RB.PS.IM.999", "RB.PS.IM.RSP"])).toBeNull()
    expect(suggestNextSentenceCode([])).toBeNull()
  })

  it("validates the manual code (max 16 chars)", () => {
    expect(sentenceCodeProblem("RB.PS.IM.060")).toBeNull()
    expect(sentenceCodeProblem("")).toMatch(/Informe/)
    expect(sentenceCodeProblem("A".repeat(17))).toMatch(/16/)
    expect(sentenceCodeProblem("a b")).toMatch(/apenas/)
  })
})
