import { describe, expect, it } from "vitest"
import type { AiCatalogs, AiEntityKey } from "@/lib/ai/entities"
import { buildInstructionSet } from "@/lib/ai/instructions"
import { buildSystemPrompt } from "@/services/ai-assistant.service"

/** Pins the text the assistant sends today, so moving it into the editable instructions changes nothing by default. */
const catalogs: AiCatalogs = {
  clients: [{ id: "c1", name: "ITE - Toledo" }],
  analysts: [{ id: "a1", name: "João" }],
  requesters: [{ id: "r1", name: "Ana", parentId: "c1" }],
  departments: [{ id: "d1", name: "Secretaria" }],
  demandTypes: [{ id: "t1", name: "Suporte" }],
  contracts: [],
  projects: [],
  users: [],
}
const all: AiEntityKey[] = ["demand", "client", "project", "customField"]
const now = new Date("2026-10-16T12:00:00Z")

describe("golden prompts", () => {
  it("chat prompt with demands", async () => {
    const prompt = buildSystemPrompt({
      entities: all,
      catalogs,
      defaultAnalystId: "a1",
      demandDefaults: "ITE: solicitante Ana (r1)",
      instructions: buildInstructionSet([]),
      now,
    })
    await expect(prompt).toMatchFileSnapshot("./__golden__/chat-with-demand.txt")
  })

  it("chat prompt without demands", async () => {
    const prompt = buildSystemPrompt({
      entities: ["client", "project"],
      catalogs,
      defaultAnalystId: null,
      demandDefaults: "",
      instructions: buildInstructionSet([]),
      now,
    })
    await expect(prompt).toMatchFileSnapshot("./__golden__/chat-without-demand.txt")
  })

  it("sql docs and documentation texts", async () => {
    const set = buildInstructionSet([])
    await expect(set.text("sql_docs.system")).toMatchFileSnapshot("./__golden__/sql-doc-system.txt")
    await expect(set.text("sql_docs.documentation-note")).toMatchFileSnapshot("./__golden__/sql-doc-note.txt")
    await expect(set.text("general.documentation-guidance")).toMatchFileSnapshot(
      "./__golden__/documentation-guidance.txt"
    )
  })
})
