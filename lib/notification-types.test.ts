import { describe, expect, it } from "vitest"
import { buildContractUsageThresholdNotification } from "@/lib/notification-types"

const build = (percent: number, threshold = 100) =>
  buildContractUsageThresholdNotification({
    clientId: "c1",
    clientName: "Cliente",
    threshold,
    percent,
    usedHours: (percent * 80) / 100,
    contractedHours: 80,
    period: "2026-12",
    periodLabel: "dezembro/2026",
  })

describe("contract usage alert wording", () => {
  it("says finished at exactly 100% and exceeded only past it", () => {
    expect(build(100).title).toBe("Contrato finalizado — Cliente (100%)")
    expect(build(100).body).not.toContain("excedeu")
    expect(build(100.1).title).toBe("Contrato excedido — Cliente (100,1%)")
    expect(build(100.1).body).toContain("excedeu o contratado")
  })

  it("keeps the attention title below 100%", () => {
    expect(build(85, 85).title).toBe("Contrato em atenção — Cliente (85%)")
  })
})
