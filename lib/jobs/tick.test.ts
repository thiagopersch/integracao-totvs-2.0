import { describe, expect, it, vi } from "vitest"

const ran: string[] = []
const task = (name: string, fail = false) => async () => {
  ran.push(name)
  if (fail) throw new Error("quebrou")
  return { created: 0 }
}

vi.mock("@/lib/prisma", () => ({ prisma: { cronRun: { upsert: vi.fn() } } }))
vi.mock("@/services/backup.service", () => ({ backupService: { runDueScheduledBackups: task("backup", true) } }))
vi.mock("@/services/demand-report.service", () => ({ demandReportService: { runDueSchedules: task("demand-report") } }))
vi.mock("@/services/rubeus-routine.service", () => ({ rubeusRoutineService: { runDue: task("rubeus-routine") } }))
vi.mock("@/services/demand-sheet-sync.service", () => ({ demandSheetSyncService: { runDue: task("sheet-sync") } }))

const { MINUTE_TASKS, runMinuteTasks } = await import("./cron")

describe("runMinuteTasks", () => {
  it("runs every task due each minute even when one fails", async () => {
    const { result, failed } = await runMinuteTasks()
    expect([...ran].sort()).toEqual([...MINUTE_TASKS].sort())
    expect(MINUTE_TASKS).toHaveLength(4)
    expect(failed).toBe(true)
    expect(result.backup).toEqual({ error: "quebrou" })
    expect(result["sheet-sync"]).toEqual({ created: 0 })
  })
})
