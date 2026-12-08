import { describe, expect, it } from "vitest"
import { buildHistory, MAX_MESSAGES, withSources } from "./history"
import type { AiChatMessage } from "./types"

const chat: AiChatMessage[] = Array.from({ length: 70 }, (_, i) => ({
  role: i % 2 ? "assistant" : "user",
  content: `m${i}`,
}))

describe("buildHistory", () => {
  it("keeps only the latest turns", () => {
    const out = buildHistory(chat, [], false)
    expect(out).toHaveLength(MAX_MESSAGES)
    expect(out.at(-1)?.content).toBe("m69")
  })

  it("sends the cards as they are on screen, only with the new message", () => {
    const out = buildHistory(chat, [{ tempId: "r1", entity: "tag", values: { name: "Editado", color: "" } }], true)
    expect(out.at(-1)?.content).toContain('"fields":{"name":"Editado"}')
    expect(out.at(-2)?.content).toBe("m68")
  })
})

describe("withSources", () => {
  it("lists only web links", () => {
    expect(withSources("ok", [])).toBe("ok")
    const out = withSources("ok", [
      { title: "A", link: "https://tdn.totvs.com/a" },
      { title: "B", link: "manual://x" },
    ])
    expect(out).toContain("[A](https://tdn.totvs.com/a)")
    expect(out).not.toContain("manual://")
  })
})
