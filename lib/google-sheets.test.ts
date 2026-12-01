import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSheetsClient, parseServiceAccountKey, parseSpreadsheetId } from "@/lib/google-sheets";
import { demandsSummaryRows } from "@/lib/demands-xlsx";

const requests = vi.hoisted(() => [] as { url: string; method: string; data?: unknown }[]);
/** Month tabs the mocked spreadsheet has. */
const tabs = vi.hoisted(() => ({ list: [] as { sheetId: number; title: string; index: number; gridProperties: { rowCount: number } }[] }));

vi.mock("google-auth-library", () => ({
  JWT: class {
    async request(options: { url: string; method: string; data?: unknown }) {
      requests.push(options);
      if (options.url.includes("fields=")) {
        return { data: { properties: { title: "Apontamento" }, sheets: tabs.list.map((properties) => ({ properties })) } };
      }
      const duplicate = (options.data as { requests?: { duplicateSheet?: { newSheetName: string } }[] } | undefined)?.requests?.[0]
        ?.duplicateSheet;
      if (duplicate) {
        const properties = { sheetId: 99, title: duplicate.newSheetName, gridProperties: { rowCount: 20 } };
        return { data: { replies: [{ duplicateSheet: { properties } }] } };
      }
      if (options.method === "GET") {
        return { data: { values: [["DATA", "HORAS EXECUTADAS", "NOME DA DEMANDA", "DESCRIÇÃO"], [], [], ["TOTAL"]] } };
      }
      return { data: {} };
    }
  },
}));

const tab = (sheetId: number, title: string, index: number) => ({ sheetId, title, index, gridProperties: { rowCount: 20 } });

beforeEach(() => {
  requests.length = 0;
  tabs.list = [tab(7, "Outubro26", 0)];
});

describe("writeMonthlyTimesheet", () => {
  const create = async (month: { year: number; month: number }) => {
    tabs.list = [tab(7, "Outubro26", 0), tab(8, "Dezembro26", 1)];
    const client = createSheetsClient({ client_email: "a@b.com", private_key: "k" });
    const result = await client.writeMonthlyTimesheet("id", { month, periodLabel: "", rows: [] });
    const body = requests.find((r) => r.method === "POST")?.data as { requests: { duplicateSheet: object }[] };
    return { result, duplicate: body.requests[0].duplicateSheet };
  };

  it("creates a missing month as a copy of the previous one, right after it", async () => {
    const { result, duplicate } = await create({ year: 2026, month: 11 });
    expect(result).toEqual({ tabTitle: "Novembro26", created: true });
    expect(duplicate).toEqual({ sourceSheetId: 7, insertSheetIndex: 1, newSheetName: "Novembro26" });
  });

  it("creates a month older than every tab before the oldest one", async () => {
    const { result, duplicate } = await create({ year: 2026, month: 9 });
    expect(result).toEqual({ tabTitle: "Setembro26", created: true });
    expect(duplicate).toEqual({ sourceSheetId: 7, insertSheetIndex: 0, newSheetName: "Setembro26" });
  });

  it("writes the demand texts as rich text and the other columns as values", async () => {
    const client = createSheetsClient({ client_email: "a@b.com", private_key: "k" });
    await client.writeMonthlyTimesheet("id", {
      month: { year: 2026, month: 10 },
      periodLabel: "01/10/2026 a 31/10/2026",
      rows: [
        {
          date: new Date(Date.UTC(2026, 9, 1)),
          analyst: "Ana",
          hours: 2,
          name: "=Alinhamento",
          description: "## Título\ntexto **forte**",
          requester: "",
          department: "",
          client: "",
        },
      ],
    });

    const values = requests.find((r) => r.url.endsWith("/values:batchUpdate"))?.data as { data: { range: string }[] };
    expect(values.data.map((d) => d.range)).toEqual(["'Outubro26'!A2:A3", "'Outubro26'!B2:B3"]);

    const rich = requests.filter((r) => r.url === "https://sheets.googleapis.com/v4/spreadsheets/id:batchUpdate").at(-1)?.data as {
      requests: { updateCells: { range: object; rows: { values: object[] }[]; fields: string } }[];
    };
    const [name, description] = rich.requests.map((r) => r.updateCells);
    expect(name.range).toEqual({ sheetId: 7, startRowIndex: 1, endRowIndex: 3, startColumnIndex: 2, endColumnIndex: 3 });
    expect(name.rows[0].values[0]).toEqual({ userEnteredValue: { stringValue: "=Alinhamento" }, textFormatRuns: [] });
    expect(description.fields).toBe("userEnteredValue,textFormatRuns");
    expect(description.rows[0].values[0]).toEqual({
      userEnteredValue: { stringValue: "Título\ntexto forte" },
      textFormatRuns: [
        { startIndex: 0, format: { bold: true } },
        { startIndex: 6, format: {} },
        { startIndex: 13, format: { bold: true } },
      ],
    });
  });
});

describe("parseSpreadsheetId", () => {
  it("extracts the id from an edit link", () => {
    expect(parseSpreadsheetId("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-x/edit#gid=0")).toBe(
      "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-x"
    );
  });

  it("rejects links that are not spreadsheets", () => {
    expect(parseSpreadsheetId("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit")).toBeNull();
    expect(parseSpreadsheetId("qualquer coisa")).toBeNull();
  });
});

describe("parseServiceAccountKey", () => {
  it("accepts a service account key", () => {
    const key = parseServiceAccountKey(
      JSON.stringify({ type: "service_account", client_email: "sync@proj.iam.gserviceaccount.com", private_key: "-----BEGIN PRIVATE KEY-----" })
    );
    expect(key.client_email).toBe("sync@proj.iam.gserviceaccount.com");
  });

  it("rejects invalid JSON and other credential types", () => {
    expect(() => parseServiceAccountKey("{nope")).toThrow(/JSON/);
    expect(() => parseServiceAccountKey(JSON.stringify({ type: "authorized_user", client_email: "a", private_key: "b" }))).toThrow(
      /service_account/
    );
  });
});

describe("demandsSummaryRows", () => {
  it("adds a total row whose consumption only counts contracted clients", () => {
    const rows = demandsSummaryRows([
      { clientName: "A", rows: [], minutes: 600, executedMinutes: 600, scheduledMinutes: 0, usage: { baseHours: 20, extraHours: 0, contractedHours: 20 } },
      { clientName: "B", rows: [], minutes: 120, executedMinutes: 60, scheduledMinutes: 60, usage: null },
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0]["Consumo (%)"]).toBe(50);
    expect(rows[2]).toMatchObject({ Cliente: "Total", "Horas executadas": 11, "Horas contratadas": 20, "Consumo (%)": 50 });
    expect(rows[0]).not.toHaveProperty("Horas extras");
  });
});
