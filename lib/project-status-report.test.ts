import { describe, expect, it } from "vitest"
import { projectStatusReport } from "./project-status-report"

describe("projectStatusReport", () => {
  it("separates delivered, late and upcoming tasks and keeps open risks", () => {
    const task = (number: number, status: string, dueDate: string | null, completedAt: string | null = null) => ({ number, title: `T${number}`, status, dueDate, completedAt })
    const report = projectStatusReport(
      { code: "P", status: "IN_PROGRESS", progress: 50, plannedEndDate: null },
      [task(1, "DONE", null, "2026-12-20"), task(2, "TODO", "2026-12-01"), task(3, "TODO", "2026-12-30"), task(4, "CANCELLED", "2026-12-01")],
      [{ title: "R", status: "OPEN", mitigationPlan: null }],
      new Date("2026-12-24T12:00:00Z")
    )
    expect(report.rows.map((r) => r[0])).toEqual(["Resumo", "Entregue nos últimos 15 dias", "Atrasado", "Próximos 15 dias", "Risco em aberto"])
  })
})
