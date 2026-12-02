import { describe, expect, it } from "vitest"
import { allowedDocTools, isShareDocTool, isShareFeature, parseShareConfig, SHARE_DOC_TOOLS } from "@/lib/share/features"

const UUID = "7d6a0a5e-6b0b-4c58-9c5e-3b6f0d3f1a11"

describe("share config", () => {
  it("falls back to 'nothing extra allowed' for a malformed row", () => {
    expect(parseShareConfig("garbage")).toEqual({ tbcIds: [], checklistIds: [], docTools: [] })
    expect(parseShareConfig({ tbcIds: ["not-a-uuid"] })).toEqual({ tbcIds: [], checklistIds: [], docTools: [] })
    expect(parseShareConfig({ docTools: ["ADMIN"] })).toEqual({ tbcIds: [], checklistIds: [], docTools: [] })
  })

  it("keeps a valid config and defaults the rest", () => {
    expect(parseShareConfig({ tbcIds: [UUID] })).toEqual({ tbcIds: [UUID], checklistIds: [], docTools: [] })
    expect(parseShareConfig(null)).toEqual({ tbcIds: [], checklistIds: [], docTools: [] })
  })

  it("lists every doc tool when none is picked", () => {
    expect(allowedDocTools({ tbcIds: [], checklistIds: [], docTools: [] })).toEqual([...SHARE_DOC_TOOLS])
    expect(allowedDocTools({ tbcIds: [], checklistIds: [], docTools: ["SQL_DOCS"] })).toEqual(["SQL_DOCS"])
  })

  it("recognises only known modules and tools", () => {
    expect(isShareFeature("LOGS")).toBe(true)
    expect(isShareFeature("ADMIN")).toBe(false)
    expect(isShareDocTool("DOCS")).toBe(true)
    expect(isShareDocTool("LOG_ANALYSIS")).toBe(false)
  })
})
