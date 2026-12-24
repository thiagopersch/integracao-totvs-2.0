import { describe, expect, it } from "vitest"
import { bestTemplateForPercent, normalizeUsageThresholds, templateThresholdsDue, crossedThresholds, formatMonthLabel, monthForPeriod, pendingThresholds, periodKey, periodKeysInRange, sumMinutesByClient, usageLevel, usagePercent, usageTone, formatHours, isClosedScope, scopeBalanceBefore } from "./contract-usage";

describe("contract usage thresholds", () => {
  it("computes the usage percentage", () => {
    expect(usagePercent(40, 50)).toBe(80)
    expect(usagePercent(42.5, 50)).toBe(85)
    expect(usagePercent(10, 0)).toBe(0)
  })

  it("lists every threshold reached, inclusive", () => {
    expect(crossedThresholds(79.99)).toEqual([])
    expect(crossedThresholds(80)).toEqual([80])
    expect(crossedThresholds(92)).toEqual([80, 85, 90])
    expect(crossedThresholds(100)).toEqual([80, 85, 90, 95, 100])
    expect(crossedThresholds(130)).toEqual([80, 85, 90, 95, 100])
  })

  it("only returns thresholds not alerted yet — a jump 70% → 92% yields 80/85/90 (alert sent for 90)", () => {
    const pending = pendingThresholds(92, [])
    expect(pending).toEqual([80, 85, 90])
    expect(Math.max(...pending)).toBe(90)
  })

  it("does not re-alert thresholds already sent in the month", () => {
    expect(pendingThresholds(86, [80, 85])).toEqual([])
    expect(pendingThresholds(96, [80, 85])).toEqual([90, 95])
  })

  it("maps percentages to usage levels", () => {
    expect(usageLevel(50)).toBe("ok")
    expect(usageLevel(80)).toBe("warning")
    expect(usageLevel(90)).toBe("critical")
    expect(usageLevel(100)).toBe("finished")
    expect(usageLevel(100.1)).toBe("exceeded")
  })

  it("builds period keys and labels", () => {
    expect(periodKey({ year: 2026, month: 3 })).toBe("2026-03")
    expect(formatMonthLabel({ year: 2026, month: 10 })).toBe("outubro/2026")
    expect(monthForPeriod({ year: 2025 }, new Date(Date.UTC(2026, 9, 2)))).toEqual({ year: 2026, month: 10 })
    expect(monthForPeriod({ year: 2025, month: 4 })).toEqual({ year: 2025, month: 4 })
  })
})

describe("usageTone", () => {
  it("is green below 80%, yellow from 80% to under 90% and red from 90%", () => {
    expect(usageTone(0)).toBe("ok")
    expect(usageTone(79.99)).toBe("ok")
    expect(usageTone(80)).toBe("warning")
    expect(usageTone(89.99)).toBe("warning")
    expect(usageTone(90)).toBe("danger")
    expect(usageTone(150)).toBe("danger")
  })
})

describe("sumMinutesByClient", () => {
  it("counts project demands once, only breaking out their share", () => {
    const result = sumMinutesByClient(
      [{ clientId: "c1", minutes: 120 }, { clientId: "c2", minutes: 30 }],
      [{ clientId: "c1", minutes: 45 }],
    )
    expect(result.get("c1")).toEqual({ totalMinutes: 120, projectMinutes: 45 })
    expect(result.get("c2")).toEqual({ totalMinutes: 30, projectMinutes: 0 })
    expect(result.size).toBe(2)
  })
})

describe("periodKeysInRange", () => {
  it("lists the month of a month range", () => {
    expect(periodKeysInRange({ gte: new Date(Date.UTC(2026, 9, 1)), lt: new Date(Date.UTC(2026, 10, 1)) })).toEqual(["2026-10"])
  })

  it("lists every month of a year range, crossing into the next year correctly", () => {
    const keys = periodKeysInRange({ gte: new Date(Date.UTC(2026, 0, 1)), lt: new Date(Date.UTC(2027, 0, 1)) })
    expect(keys).toHaveLength(12)
    expect(keys[0]).toBe("2026-01")
    expect(keys[11]).toBe("2026-12")
    expect(periodKeysInRange({ gte: new Date(Date.UTC(2026, 10, 1)), lt: new Date(Date.UTC(2027, 1, 1)) })).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ])
  })
})

describe("escopo fechado", () => {
  const contracts = [{ contractedHours: 100, extraHours: [{ period: "2026-09", hours: 10 }, { period: "2026-10", hours: 5 }] }];

  it("não reseta no mês: o saldo desconta o consumo anterior", () => {
    expect(scopeBalanceBefore({ contracts, monthKey: "2026-09", usedMinutesBefore: 30 * 60 })).toBe(70);
    expect(scopeBalanceBefore({ contracts, monthKey: "2026-10", usedMinutesBefore: 60 * 60 })).toBe(50);
  });

  it("não fica negativo depois de estourar", () => {
    expect(scopeBalanceBefore({ contracts, monthKey: "2026-11", usedMinutesBefore: 200 * 60 })).toBe(0);
  });

  it("só CLOSED_SCOPE acumula; sem tipo conta como Commit", () => {
    expect(isClosedScope({ type: "CLOSED_SCOPE" })).toBe(true);
    expect(isClosedScope({ type: "COMMIT" })).toBe(false);
    expect(isClosedScope({ type: null })).toBe(false);
  });
});

describe("limiares por template", () => {
  it("normaliza: inteiros válidos, únicos e em ordem", () => {
    expect(normalizeUsageThresholds([90, 80, 80, 0, 1.5, 501, 100])).toEqual([80, 90, 100]);
    expect(normalizeUsageThresholds([])).toEqual([]);
  });

  it("não envia abaixo do primeiro limiar", () => {
    expect(templateThresholdsDue(79.9, [80, 90], [])).toEqual({ send: null, claim: [] });
  });

  it("envia só o maior limiar atingido e registra todos os atingidos", () => {
    expect(templateThresholdsDue(92, [80, 90, 100], [])).toEqual({ send: 90, claim: [80, 90] });
  });

  it("não repete um limiar já enviado no mês", () => {
    expect(templateThresholdsDue(85, [80, 90], [80])).toEqual({ send: null, claim: [] });
    expect(templateThresholdsDue(91, [80, 90], [80])).toEqual({ send: 90, claim: [90] });
  });

  it("100% e acima disparam o limiar de 100", () => {
    expect(templateThresholdsDue(130, [100], [])).toEqual({ send: 100, claim: [100] });
  });

  it("reenvio manual escolhe o template do maior limiar já atingido", () => {
    const templates = [{ thresholds: [80] }, { thresholds: [90] }, { thresholds: [100] }];
    expect(bestTemplateForPercent(95, templates)).toBe(1);
    expect(bestTemplateForPercent(100, templates)).toBe(2);
    expect(bestTemplateForPercent(50, templates)).toBe(-1);
  });
});

describe("usage percentage never rounds up", () => {
  it("keeps 79,98h of 80h below 100%", () => {
    expect(usagePercent(79.98, 80)).toBe(99.9)
    expect(usageLevel(usagePercent(79.98, 80))).toBe("critical")
    expect(usagePercent(80, 80)).toBe(100)
  })

  it("is exceeded only past the contracted hours, even by one minute", () => {
    expect(usageLevel(usagePercent(80, 80))).toBe("finished")
    expect(usagePercent(80 + 1 / 60, 80)).toBe(100.1)
    expect(usageLevel(usagePercent(80 + 1 / 60, 80))).toBe("exceeded")
  })

  it("is not fooled by float noise", () => {
    expect(usagePercent(57, 100)).toBe(57)
    expect(usagePercent(0.57, 1)).toBe(57)
  })
})

describe("formatHours", () => {
  it("shows hours and minutes", () => {
    expect(formatHours(79.98)).toBe("79h59")
    expect(formatHours(80)).toBe("80h")
    expect(formatHours(1.08)).toBe("1h05")
    expect(formatHours(0.75)).toBe("45min")
    expect(formatHours(0)).toBe("0h")
    expect(formatHours(1234.5)).toBe("1.234h30")
  })
})
