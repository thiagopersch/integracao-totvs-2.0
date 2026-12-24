import { describe, expect, it } from "vitest"
import { isSoapWriteMethod } from "@/lib/soap/write-methods"

describe("isSoapWriteMethod", () => {
  it("flags the methods that change data, whatever the casing", () => {
    for (const method of ["SaveRecord", "DELETERECORD", "DeleteRecordByKey", "ExecuteWithXmlParamsAsync", "ExecuteProcess"]) {
      expect(isSoapWriteMethod(method)).toBe(true)
    }
  })

  it("leaves reads alone", () => {
    for (const method of ["GetSchema", "ReadView", "ReadRecord", "RealizarConsultaSQL", "GetProcessStatus", "", undefined]) {
      expect(isSoapWriteMethod(method)).toBe(false)
    }
  })
})
