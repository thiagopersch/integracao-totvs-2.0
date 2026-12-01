import { beforeEach, describe, expect, it, vi } from "vitest";
import { demandSheetSyncService } from "@/services/demand-sheet-sync.service";

const db = vi.hoisted(() => ({
  demandSheetSync: { findFirst: vi.fn(), update: vi.fn() },
  demand: { findMany: vi.fn() },
}));
const writeMonthlyTimesheet = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/services/audit.service", () => ({ auditService: { log: vi.fn() } }));
vi.mock("@/services/notification.service", () => ({ notificationService: { broadcastToOrganization: vi.fn() } }));
vi.mock("@/services/demand.service", () => ({ demandIncludeRelations: {} }));
vi.mock("@/services/google-settings.service", () => ({
  googleSettingsService: { getClient: async () => ({ client: { writeMonthlyTimesheet } }) },
}));

// 16/10/2026 in São Paulo.
const NOW = new Date("2026-10-16T13:00:00Z");
const sync = {
  id: "s1",
  organizationId: "org",
  name: "Apontamento",
  spreadsheetId: "sheet",
  period: "currentMonth",
  clientIds: [],
  analystIds: [],
  schedule: "NONE",
  isActive: true,
};

const run = (reference?: { year: number; month: number }) =>
  demandSheetSyncService.run("s1", "org", { trigger: "manual", now: NOW, reference });

describe("demandSheetSyncService.run", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.demandSheetSync.findFirst.mockResolvedValue(sync);
    db.demand.findMany.mockResolvedValue([]);
    writeMonthlyTimesheet.mockResolvedValue({ tabTitle: "Setembro26", created: true });
  });

  it("fills the chosen month with its demands and keeps the pending update of the current month", async () => {
    const result = await run({ year: 2026, month: 9 });

    expect(db.demand.findMany.mock.calls[0][0].where.date).toEqual({
      gte: new Date("2026-09-01T00:00:00Z"),
      lt: new Date("2026-10-01T00:00:00Z"),
    });
    expect(writeMonthlyTimesheet).toHaveBeenCalledWith("sheet", {
      month: { year: 2026, month: 9 },
      periodLabel: "01/09/2026 a 30/09/2026",
      rows: [],
    });
    expect(result).toEqual({ status: "SUCCESS", message: "0 demanda(s) na aba Setembro26 (criada) — setembro/2026" });
    expect(db.demandSheetSync.update.mock.calls[0][0].data).not.toHaveProperty("pendingSyncAt");
  });

  it("clears the pending update when the chosen month is the sync's own", async () => {
    await run({ year: 2026, month: 10 });
    expect(db.demandSheetSync.update.mock.calls[0][0].data).toHaveProperty("pendingSyncAt", null);
  });

  it("without a chosen month follows the registered period", async () => {
    db.demandSheetSync.findFirst.mockResolvedValue({ ...sync, period: "previousMonth" });
    await run();
    expect(writeMonthlyTimesheet.mock.calls[0][1].month).toEqual({ year: 2026, month: 9 });
    expect(db.demandSheetSync.update.mock.calls[0][0].data).toHaveProperty("pendingSyncAt", null);
  });
});
