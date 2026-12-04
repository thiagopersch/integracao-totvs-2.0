import { describe, expect, it } from "vitest"
import { groupByPortal, parseProcessKeys, processKey, pruneByPortals, selectionFromParams } from "./process-selection"

describe("process selection", () => {
  it("keeps each process with its portal and ignores malformed keys", () => {
    expect(parseProcessKeys([processKey("1", "10"), "10", "a:b", processKey(2, 10)])).toEqual([
      { idPortal: "1", idPs: "10" },
      { idPortal: "2", idPs: "10" },
    ])
  })

  it("drops the processes of unselected portals", () => {
    expect(pruneByPortals(["1:10", "2:20", "11:30"], ["1"])).toEqual(["1:10"])
  })

  it("groups the picked processes by portal", () => {
    expect([...groupByPortal(["1:10", "2:20", "1:11"])]).toEqual([
      ["1", ["10", "11"]],
      ["2", ["20"]],
    ])
  })

  it("reads a generation saved with a single portal and process", () => {
    expect(selectionFromParams({ idPortal: "1", idPs: "10" })).toEqual({ idPortals: ["1"], processos: ["1:10"] })
    expect(selectionFromParams({ idPortal: "1", idPs: "" })).toEqual({ idPortals: ["1"], processos: [] })
    expect(selectionFromParams({})).toEqual({ idPortals: [], processos: [] })
  })

  it("reads a generation saved with lists", () => {
    expect(selectionFromParams({ idPortals: ["1", "2"], processos: ["2:20"] })).toEqual({
      idPortals: ["1", "2"],
      processos: ["2:20"],
    })
  })
})
