import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({
  prisma: {
    soapEndpointType: {
      findMany: vi.fn(async () => [{ id: "t", methods: [{ id: "a", method: "ReadRecord" }, { id: "b", method: " GetSchema " }] }]),
    },
  },
}))

import { soapEndpointService } from "./soap-endpoint.service"

describe("soapEndpointService.listAllTypes", () => {
  it("returns methods in the SoapMethod form, however they were typed", async () => {
    const [type] = await soapEndpointService.listAllTypes()
    expect(type.methods.map((m) => m.method)).toEqual(["READRECORD", "GETSCHEMA"])
  })
})
