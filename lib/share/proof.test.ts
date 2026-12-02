import { beforeAll, describe, expect, it } from "vitest"
import { signPrimaryKey, verifyPrimaryKey, type PrimaryKeyScope } from "@/lib/share/proof"

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-with-more-than-sixteen-chars"
})

const scope: PrimaryKeyScope = { linkId: "link-1", checklistId: "chk-1", processoId: "ps-1", dataserverCode: "EduPSProcessoSeletivoData" }

describe("primary key proof", () => {
  it("accepts a key the server signed", () => {
    expect(verifyPrimaryKey(scope, "1;1052", signPrimaryKey(scope, "1;1052"))).toBe(true)
  })

  it("rejects another key, even with a valid proof for a different one", () => {
    expect(verifyPrimaryKey(scope, "1;9999", signPrimaryKey(scope, "1;1052"))).toBe(false)
  })

  it.each([
    ["link", { ...scope, linkId: "link-2" }],
    ["checklist", { ...scope, checklistId: "chk-2" }],
    ["processo", { ...scope, processoId: "ps-2" }],
    ["data server", { ...scope, dataserverCode: "OutroData" }],
  ])("is bound to the %s", (_, other) => {
    expect(verifyPrimaryKey(other, "1;1052", signPrimaryKey(scope, "1;1052"))).toBe(false)
  })

  it("rejects an empty, short or garbage proof", () => {
    for (const proof of ["", "short", "x".repeat(24), "!".repeat(24)]) expect(verifyPrimaryKey(scope, "1;1052", proof)).toBe(false)
  })

  it("does not let a key smuggle a different scope through the separator", () => {
    const forged = { ...scope, dataserverCode: `${scope.dataserverCode}","1;1052` }
    expect(verifyPrimaryKey(forged, "x", signPrimaryKey(scope, "1;1052"))).toBe(false)
  })
})
