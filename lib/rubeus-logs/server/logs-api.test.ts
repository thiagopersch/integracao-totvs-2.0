import { describe, expect, it } from "vitest"
import { filterLogsByPortals, logFilterBody, logTargets } from "@/lib/rubeus-logs/server/logs-api"
import { LOG_TYPE_IDS, type LogTypeFilter } from "@/lib/rubeus-logs/types"
import type { RubeusClient } from "@/lib/ps-docs/server/rubeus-client"

describe("logFilterBody", () => {
  it("matches the payload the Rubeus admin sends with every filter", () => {
    expect(logFilterBody({ typeIds: [1], portalId: 5757, from: "2026-11-23", to: "2026-11-23", selectiveProcessIds: [23430, 23431], minDurationMs: 2000 })).toEqual({
      duration: 2000,
      selective_process_id: [23430, 23431],
      portal_id: [5757],
      type_id: [1],
      created_at: ["2026-11-23", "2026-11-23"],
    })
  })

  it("leaves out the optional filters (no period = most recent logs)", () => {
    expect(logFilterBody({ typeIds: [0, 1], portalId: 4997, minDurationMs: 0 })).toEqual({ portal_id: [4997], type_id: [0, 1] })
  })

  it("leaves out portal_id when no portal is chosen", () => {
    expect(logFilterBody({ typeIds: [1] })).toEqual({ type_id: [1] })
  })
})

describe("logTargets", () => {
  it("queries every selected portal when no process is picked", () => {
    expect(logTargets([1, 2], [])).toEqual([{ portalId: 1 }, { portalId: 2 }])
  })

  it("queries only the portals with a pick, each with its own processes", () => {
    expect(logTargets([1, 2, 3], ["1:10", "3:30", "1:11", "9:90"])).toEqual([
      { portalId: 1, selectiveProcessIds: [10, 11] },
      { portalId: 3, selectiveProcessIds: [30] },
    ])
  })
})

describe("filterLogsByPortals", () => {
  const row = (id: number, created_at: string, portal_id: number) => ({ id, created_at, portal_id })
  const fakeClient = (handler: (body: { portal_id?: number[] }) => unknown) =>
    ({
      post: async (_url: string, body: { portal_id?: number[] }) => {
        const data = handler(body)
        if (data instanceof Error) throw data
        return { status: 200, data: { data } }
      },
    }) as unknown as RubeusClient

  it("merges the portals, drops duplicate ids and sorts newest first", async () => {
    const client = fakeClient((body) =>
      body.portal_id?.[0] === 1
        ? [row(10, "2026-12-01 10:00:00", 1), row(11, "2026-12-01 12:00:00", 1)]
        : [row(11, "2026-12-01 12:00:00", 2), row(12, "2026-12-01 11:00:00", 2)]
    )
    const { logs, failed } = await filterLogsByPortals(client, [{ portalId: 1 }, { portalId: 2 }], { typeIds: [1] })
    expect(failed).toEqual([])
    expect(logs.map((l) => l.id)).toEqual([11, 12, 10])
  })

  it("reports the portal that failed and keeps the others", async () => {
    const client = fakeClient((body) => (body.portal_id?.[0] === 2 ? new Error("timeout") : [row(10, "2026-12-01 10:00:00", 1)]))
    const { logs, failed } = await filterLogsByPortals(client, [{ portalId: 1 }, { portalId: 2 }], { typeIds: [1] })
    expect(logs.map((l) => l.id)).toEqual([10])
    expect(failed.map((f) => f.portalId)).toEqual([2])
  })
})

describe("search type selection", () => {
  it("sends the type_id picked in the field — Erro, Info or Todos", () => {
    const cases: [LogTypeFilter, number[]][] = [
      ["error", [1]],
      ["info", [0]],
      ["all", [0, 1]],
    ]
    for (const [type, ids] of cases) {
      expect(LOG_TYPE_IDS[type]).toEqual(ids)
      expect(logFilterBody({ typeIds: LOG_TYPE_IDS[type], portalId: 1 }).type_id).toEqual(ids)
    }
  })

  it("asks every portal for the same type", async () => {
    const seen: unknown[] = []
    const client = {
      post: async (_url: string, body: { type_id: number[] }) => {
        seen.push(body.type_id)
        return { status: 200, data: { data: [] } }
      },
    } as unknown as RubeusClient
    await filterLogsByPortals(client, [{ portalId: 1 }, { portalId: 2 }], { typeIds: LOG_TYPE_IDS.info })
    expect(seen).toEqual([[0], [0]])
  })
})
