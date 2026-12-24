import { describe, expect, it } from "vitest"
import { isReadOnlySql } from "./sql-readonly"

describe("isReadOnlySql", () => {
  it("accepts a single query, even when a text or comment mentions a write", () => {
    expect(isReadOnlySql("SELECT NOME FROM PPESSOA WHERE NOME = 'delete'; ")).toBe(true)
    expect(isReadOnlySql("-- update\nWITH a AS (SELECT 1 x) SELECT * FROM a")).toBe(true)
  })

  it("refuses writes, several statements and SELECT INTO", () => {
    for (const sql of ["DELETE FROM PPESSOA", "SELECT 1; DROP TABLE X", "SELECT * INTO X FROM Y", "EXEC sp_who", "SELECT 1 UPDATE X SET A=1", ""]) {
      expect(isReadOnlySql(sql)).toBe(false)
    }
  })
})
