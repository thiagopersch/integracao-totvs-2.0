import { describe, expect, it } from "vitest"
import { isProcessSchemaResponse } from "@/utils/process-validation"

describe("isProcessSchemaResponse", () => {
  it("accepts the parameter object of a real process", () => {
    expect(isProcessSchemaResponse("<EduMatricParamsProc><CodColigada>1</CodColigada></EduMatricParamsProc>")).toBe(true)
  })

  it("rejects plain-text errors, empty results and the bare response wrapper", () => {
    expect(isProcessSchemaResponse("Processo não encontrado")).toBe(false)
    expect(isProcessSchemaResponse("")).toBe(false)
    expect(isProcessSchemaResponse('<GetSchemaResponse><GetSchemaResult nil="true"/></GetSchemaResponse>')).toBe(false)
  })
})
