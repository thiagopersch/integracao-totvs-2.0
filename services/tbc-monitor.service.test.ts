import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/services/notification.service", () => ({ notificationService: {} }))
vi.mock("@/services/security-settings.service", () => ({ securitySettingsService: {} }))
vi.mock("@/services/soap.service", () => ({ soapService: {} }))

import { monitorTransition } from "./tbc-monitor.service"

describe("monitorTransition", () => {
  it("alerts once after two failures in a row", () => {
    expect(monitorTransition([false])).toBeNull()
    expect(monitorTransition([false, true])).toBeNull()
    expect(monitorTransition([false, false])).toBe("down")
    expect(monitorTransition([false, false, true])).toBe("down")
    expect(monitorTransition([false, false, false])).toBeNull()
  })
  it("announces the recovery only after an announced outage", () => {
    expect(monitorTransition([true, false, false])).toBe("up")
    expect(monitorTransition([true, false, true])).toBeNull()
    expect(monitorTransition([true, true, false])).toBeNull()
  })
})
