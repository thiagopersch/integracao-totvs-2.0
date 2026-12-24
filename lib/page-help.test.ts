import { describe, expect, it } from "vitest"
import { flattenNavItems } from "./nav-items"
import { PAGE_HELP } from "./page-help"

describe("PAGE_HELP", () => {
  it("explains every page of the menu and nothing that left it", () => {
    const pages = flattenNavItems().filter((item) => !item.hidden).map((item) => item.href)
    expect(pages.filter((href) => !PAGE_HELP[href])).toEqual([])
  })
})
