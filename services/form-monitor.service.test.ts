import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/services/notification.service", () => ({ notificationService: {} }))

import { failureAlert, pageProblem } from "./form-monitor.service"

describe("form monitor", () => {
  it("flags error status and a missing expected text", () => {
    expect(pageProblem(200, "Inscreva-se", "Inscreva")).toBeNull()
    expect(pageProblem(503, "", null)).toContain("503")
    expect(pageProblem(200, "Manutenção", "Inscreva")).not.toBeNull()
  })

  it("alerts on the second failure only, and on recovery after an alert", () => {
    expect([failureAlert(0, false), failureAlert(1, false), failureAlert(2, false)]).toEqual([null, "down", null])
    expect([failureAlert(1, true), failureAlert(3, true)]).toEqual([null, "up"])
  })
})
