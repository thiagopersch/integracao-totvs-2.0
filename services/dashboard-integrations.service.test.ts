import { describe, expect, it, vi } from "vitest"
import { toClientChart } from "@/lib/dashboard-client-chart"
import { toInstantRange } from "@/lib/app-time"
import { dashboardIntegrationsService } from "@/services/dashboard-integrations.service"

const queryRaw = vi.hoisted(() => vi.fn())
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: queryRaw } }))

describe("SOAP chart per client", () => {
  it("puts each client's calls on the same day as the total", async () => {
    const range = toInstantRange({ gte: new Date("2026-12-01T00:00:00Z"), lt: new Date("2026-12-02T00:00:00Z") })
    queryRaw.mockResolvedValueOnce([{ key: "2026-12-01", ok: 2, fail: 1 }])
    queryRaw.mockResolvedValueOnce([{ key: "2026-12-01", cid: "a", total: 3 }])

    const days = await dashboardIntegrationsService.getSoapDaily("org", ["a"], range)
    const byClient = await dashboardIntegrationsService.getSoapDailyByClient("org", ["a"], range)

    expect(toClientChart(days, byClient, ["a"])).toEqual([{ date: "01/12", calls: 3, a: 3 }])
  })
})
