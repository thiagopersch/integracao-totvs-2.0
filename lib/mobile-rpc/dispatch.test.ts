import { describe, expect, it } from "vitest"
import { grantLabel, isFailedActionResult, passesGrant, toEntryArgs, toJson } from "./dispatch"
import { listParams } from "./define"

describe("passesGrant", () => {
  const perms = ["tags:read", "tags:create"]
  it("checks a single permission", () => {
    expect(passesGrant(["tags", "read"], perms)).toBe(true)
    expect(passesGrant(["tags", "delete"], perms)).toBe(false)
  })
  it("accepts any one of anyOf", () => {
    expect(
      passesGrant(
        {
          anyOf: [
            ["x", "y"],
            ["tags", "create"],
          ],
        },
        perms
      )
    ).toBe(true)
    expect(passesGrant({ anyOf: [["x", "y"]] }, perms)).toBe(false)
  })
  it("lets any signed-in user through a session grant", () => {
    expect(passesGrant("session", [])).toBe(true)
  })
  it("labels the first permission", () => {
    expect(
      grantLabel({
        anyOf: [
          ["a", "b"],
          ["c", "d"],
        ],
      })
    ).toEqual(["a", "b"])
  })
})

describe("toEntryArgs", () => {
  it("turns form positions into FormData and keeps the rest", () => {
    const args = toEntryArgs({ form: [1] }, ["id-1", { name: "Tag", ids: ["a", "b"], keep: undefined }])!
    expect(args[0]).toBe("id-1")
    const form = args[1] as FormData
    expect(form.get("name")).toBe("Tag")
    expect(form.getAll("ids")).toEqual(["a", "b"])
    expect(form.has("keep")).toBe(false)
  })
  it("turns an uploaded file into a File", () => {
    const args = toEntryArgs({ form: [0] }, [{ image: { __file: { name: "a.png", type: "image/png", base64: "aGVsbG8=" } } }])!
    const file = (args[0] as FormData).get("image") as File
    expect(file).toBeInstanceOf(File)
    expect(file.name).toBe("a.png")
    expect(file.size).toBe(5)
  })
  it("defaults to no args and refuses non-arrays and long lists", () => {
    expect(toEntryArgs({}, undefined)).toEqual([])
    expect(toEntryArgs({}, { a: 1 })).toBeNull()
    expect(toEntryArgs({}, new Array(20).fill(1))).toBeNull()
  })
})

describe("results", () => {
  it("spots failed action results", () => {
    expect(isFailedActionResult({ success: false, error: "x" })).toBe(true)
    expect(isFailedActionResult({ success: true })).toBe(false)
    expect(isFailedActionResult([1])).toBe(false)
  })
  it("serializes BigInt, Map and Set", () => {
    expect(toJson({ n: BigInt(3), m: new Map([["a", 1]]), s: new Set([1]) })).toBe('{"n":3,"m":{"a":1},"s":[1]}')
  })
})

describe("listParams", () => {
  it("bounds page size and drops unsafe sort fields", () => {
    expect(listParams({ page: -3, pageSize: 999, sort: { field: "name; drop", direction: "asc" } })).toEqual({
      page: 1,
      pageSize: 50,
      search: undefined,
      sort: undefined,
      filters: undefined,
    })
    expect(
      listParams({ search: "  a ", sort: { field: "createdAt" }, filters: { status: "true", x: 1 } })
    ).toMatchObject({
      search: "a",
      sort: { field: "createdAt", direction: "desc" },
      filters: { status: "true" },
    })
  })
})
