import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { demandsXlsxBuffer } from "@/lib/demands-xlsx";
import { toExportRows, type DemandForExport } from "@/lib/export-mappers";

const demand = (durationMinutes: number, name = String(durationMinutes), day = "2026-10-05") =>
  ({ date: new Date(day), durationMinutes, name, description: "", analysts: [], requesters: [], departments: [] }) as unknown as DemandForExport;

describe("exported hours", () => {
  it("close the month exactly when rows are summed", () => {
    // 1h14 + 2h29 + 59min + 45h18 = 50h; rounded per row they add up to 49,99.
    const rows = toExportRows([74, 149, 59, 2718].map((minutes) => demand(minutes)));
    const sheet = XLSX.read(demandsXlsxBuffer(rows), { type: "buffer", cellNF: true }).Sheets.Demandas;
    const cells = [2, 3, 4, 5].map((line) => sheet[`C${line}`]);
    expect(cells.reduce((sum, cell) => sum + cell.v, 0)).toBeCloseTo(50, 8);
    expect(cells[0].z).toBe("0.00");
  });

  it("become one row for the same activity on the same day", () => {
    const rows = toExportRows([
      demand(120, "PS Incoming", "2026-12-28"),
      demand(30, "PS Incoming ", "2026-12-28"),
      demand(30, "Logs", "2026-12-28"),
      demand(120, "PS Incoming", "2026-12-28"),
      demand(5, "PS Incoming", "2026-12-29"),
    ]);
    expect(rows.map((r) => [r["Nome da demanda"], r["Horas executadas"]])).toEqual([
      ["PS Incoming", 4.5],
      ["Logs", 0.5],
      ["PS Incoming", 5 / 60],
    ]);
  });
});
