import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { demandsXlsxBuffer } from "@/lib/demands-xlsx";
import { toExportRows, type DemandForExport } from "@/lib/export-mappers";

const demand = (durationMinutes: number) =>
  ({ date: new Date("2026-10-05"), durationMinutes, name: "d", description: "", analysts: [], requesters: [], departments: [] }) as unknown as DemandForExport;

describe("exported hours", () => {
  it("close the month exactly when rows are summed", () => {
    // 1h14 + 2h29 + 59min + 45h18 = 50h; rounded per row they add up to 49,99.
    const rows = toExportRows([74, 149, 59, 2718].map(demand));
    const sheet = XLSX.read(demandsXlsxBuffer(rows), { type: "buffer", cellNF: true }).Sheets.Demandas;
    const cells = [2, 3, 4, 5].map((line) => sheet[`C${line}`]);
    expect(cells.reduce((sum, cell) => sum + cell.v, 0)).toBeCloseTo(50, 8);
    expect(cells[0].z).toBe("0.00");
  });
});
