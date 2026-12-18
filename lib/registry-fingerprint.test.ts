import { describe, expect, it } from "vitest"
import { changedRegistries, fingerprintFromRows, parseFingerprint, parseKeys, tagsForChanged } from "./registry-fingerprint"

const empty = { clients: [], analysts: [], branches: [], requesters: [], departments: [], demandTypes: [], tags: [] }
const requester = (over: Partial<{ updatedAt: Date; clientIds: string[]; branches: unknown[]; departmentIds: string[] }> = {}) => ({
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  clientIds: ["c1"],
  branches: [],
  departmentIds: [],
  ...over,
})
const department = (over: Partial<{ updatedAt: Date; clientIds: string[]; requesterIds: string[]; branches: unknown[] }> = {}) => ({
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  clientIds: ["c1"],
  requesterIds: [],
  branches: [],
  ...over,
})

describe("registry fingerprint", () => {
  it("is stable and reports nothing changed for identical data", () => {
    const rows = { ...empty, requesters: [requester()], departments: [department()] }
    expect(changedRegistries(fingerprintFromRows(rows), fingerprintFromRows(rows))).toEqual([])
  })

  it("notices a new department and a new requester link", () => {
    const before = fingerprintFromRows({ ...empty, requesters: [requester()], departments: [department()] })
    const newDepartment = fingerprintFromRows({ ...empty, requesters: [requester()], departments: [department(), department()] })
    expect(changedRegistries(before, newDepartment)).toEqual(["departments"])
    const linked = fingerprintFromRows({ ...empty, requesters: [requester()], departments: [department({ requesterIds: ["r1"] })] })
    expect(changedRegistries(before, linked)).toEqual(["departments"])
  })

  it("notices edits through the last update and removals through the count", () => {
    const before = fingerprintFromRows({ ...empty, requesters: [requester(), requester()] })
    const edited = fingerprintFromRows({ ...empty, requesters: [requester(), requester({ updatedAt: new Date("2026-12-02T10:00:00Z") })] })
    const removed = fingerprintFromRows({ ...empty, requesters: [requester()] })
    expect(changedRegistries(before, edited)).toEqual(["requesters"])
    expect(changedRegistries(before, removed)).toEqual(["requesters"])
  })

  it("expires requesters and departments together", () => {
    expect(tagsForChanged(["departments"]).sort()).toEqual(["departments", "requesters"])
    expect(tagsForChanged(["clients", "tags"]).sort()).toEqual(["clients", "tags"])
  })

  it("treats a missing or malformed client signature as changed", () => {
    const current = fingerprintFromRows(empty)
    expect(changedRegistries(parseFingerprint(null), current, parseKeys("clients,tags"))).toEqual(["clients", "tags"])
    expect(changedRegistries(parseFingerprint("{oops"), current, parseKeys("clients"))).toEqual(["clients"])
    expect(changedRegistries(parseFingerprint(JSON.stringify(current)), current)).toEqual([])
  })

  it("limits the comparison to the requested keys and ignores unknown names", () => {
    expect(parseKeys("tags,nope,roles")).toEqual(["tags", "roles"])
    expect(parseKeys(null)).toContain("contracts")
    const before = fingerprintFromRows({ ...empty, tags: [{ updatedAt: new Date("2026-12-01T10:00:00Z") }] })
    const edited = fingerprintFromRows({ ...empty, tags: [{ updatedAt: new Date("2026-12-02T10:00:00Z") }] })
    expect(changedRegistries(before, edited, ["clients"])).toEqual([])
    expect(changedRegistries(before, edited, ["tags"])).toEqual(["tags"])
  })
})
