import { describe, expect, it, vi } from "vitest";
import { createSheetsClient, parseServiceAccountKey, parseSpreadsheetId } from "@/lib/google-sheets";
import { demandsSummaryRows } from "@/lib/demands-xlsx";

const requests = vi.hoisted(() => [] as { url: string; method: string; data?: unknown }[]);

vi.mock("google-auth-library", () => ({
  JWT: class {
    async request(options: { url: string; method: string; data?: unknown }) {
      requests.push(options);
      if (options.url.includes("fields=")) {
        return { data: { properties: { title: "Apontamento" }, sheets: [{ properties: { sheetId: 7, title: "Outubro26", gridProperties: { rowCount: 20 } } }] } };
      }
      if (options.method === "GET") {
        return { data: { values: [["DATA", "HORAS EXECUTADAS", "NOME DA DEMANDA", "DESCRIÇÃO"], [], [], ["TOTAL"]] } };
      }
      return { data: {} };
    }
  },
}));

describe("writeMonthlyTimesheet", () => {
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
