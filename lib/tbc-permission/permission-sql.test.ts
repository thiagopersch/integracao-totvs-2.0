import { describe, expect, it } from "vitest"
import { PERMISSION_BASE_TABLES, permissionSqlProblem, permissionTables, sameSql } from "./permission-sql"

const link = (masterTable: string, childTable: string) => ({
  masterTable,
  childTable,
  masterField: "A",
  childField: "A",
})

describe("permissionTables", () => {
  it("adds G tables linked to the permission tables only", () => {
    const tables = permissionTables([
      link("GPERFIL", "GACESSO"),
      link("GCOLIGADA", "GFILIAL"),
      link("GPERFIL", "SPSUSUARIO"),
    ])
    expect(tables).toEqual([...PERMISSION_BASE_TABLES, "GACESSO"])
  })
})

describe("permissionSqlProblem", () => {
  const problem = (sql: string) => permissionSqlProblem(sql, PERMISSION_BASE_TABLES)

  it("accepts a single SELECT over permission tables", () => {
    expect(
      problem("SELECT G.CODSISTEMA, COUNT(*) FROM GPERMIS G WHERE G.CODUSUARIO = :CODUSUARIO GROUP BY G.CODSISTEMA;")
    ).toBeNull()
  })

  it("ignores keywords inside strings and comments", () => {
    expect(problem("-- delete\nSELECT 'drop; x' AS A FROM GPERFIL")).toBeNull()
  })

  it.each([
    "DELETE FROM GPERFIL",
    "SELECT NOME FROM GPERFIL; DROP TABLE GPERFIL",
    "SELECT NOME INTO X FROM GPERFIL",
    "SELECT * FROM GUSUARIO",
    "SELECT U.* FROM GUSUARIO U",
    "SELECT U.SENHA FROM GUSUARIO U",
    "SELECT NOME FROM PFUNC",
    "",
  ])("rejects %s", (sql) => {
    expect(problem(sql)).not.toBeNull()
  })
})

describe("sameSql", () => {
  it("ignores spacing, case, comments and the final semicolon", () => {
    expect(
      sameSql("select a.x\n  from GPERFIL a -- c\n where a.y='S';", "SELECT A.X FROM gperfil A WHERE A.Y = 'S'")
    ).toBe(true)
  })

  it("keeps string literals significant", () => {
    expect(sameSql("SELECT 'a' FROM GPERFIL", "SELECT 'A' FROM GPERFIL")).toBe(false)
  })
})
