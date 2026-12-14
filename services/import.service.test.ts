import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { importService } = await import("@/services/import.service");

const candidates = {
  clients: [{ id: "c1", name: "Alfa" }, { id: "c2", name: "Beta" }],
  branches: [
    { id: "f1", clientId: "c1", name: "Matriz" },
    { id: "g1", clientId: "c2", name: "Matriz" },
  ],
  analysts: [{ id: "a1", name: "João" }],
  requesters: [],
  departments: [],
  demandTypes: [],
};

function parse(header: string[], row: unknown[]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([header, row]), "Julho");
  const buffer = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return importService.matchRows(importService.parseWorkbook(buffer).rows, candidates)[0];
}

const header = ["DATA", "ANALISTA", "HORAS", "DEMANDA", "DESCRIÇÃO", "CLIENTE"];
const row = ["01/07/2026", "João", 1, "Ajuste", "Detalhe", "Beta"];

describe("import branch column", () => {
  it("matches the branch within the client of the row", () => {
    expect(parse([...header, "FILIAL"], [...row, "Matriz"]).branch.matchedId).toBe("g1");
  });

  it("leaves the branch empty when the sheet has no column", () => {
    expect(parse(header, row).branch).toMatchObject({ rawValue: "", matchedId: null });
  });
});
