import { describe, expect, it } from "vitest";
import { analystPay, marginOf, monthsOfPeriod, roiPercent, shortMonthLabel } from "./finance";

describe("analystPay", () => {
  it("divide o bruto em imposto e líquido pela alíquota do analista", () => {
    expect(analystPay(1000, 15)).toEqual({ gross: 1000, tax: 150, net: 850 });
  });

  it("sem alíquota o líquido é igual ao bruto", () => {
    expect(analystPay(1234.56, null)).toEqual({ gross: 1234.56, tax: 0, net: 1234.56 });
  });

  it("limita a alíquota entre 0 e 100", () => {
    expect(analystPay(100, 250).net).toBe(0);
    expect(analystPay(100, -5).tax).toBe(0);
  });

  it("arredonda em centavos", () => {
    const pay = analystPay(100.01, 7.5);
    expect(pay.tax).toBe(7.5);
    expect(pay.net).toBe(92.51);
  });
});

describe("marginOf / roiPercent", () => {
  it("margem = receita − custo − despesas", () => {
    expect(marginOf(10000, 6000, 1000)).toBe(3000);
  });

  it("ROI = margem sobre o que foi gasto", () => {
    expect(roiPercent(10000, 6000, 1000)).toBe(42.86);
  });

  it("ROI negativo quando gasta mais do que recebe", () => {
    expect(roiPercent(500, 1000, 0)).toBe(-50);
  });

  it("ROI nulo quando não houve gasto", () => {
    expect(roiPercent(5000, 0, 0)).toBeNull();
  });
});

describe("monthsOfPeriod", () => {
  const now = { year: 2026, month: 12 };
  it("sem período usa o mês atual", () => {
    expect(monthsOfPeriod(null, now)).toEqual([now]);
  });
  it("um mês escolhido", () => {
    expect(monthsOfPeriod({ year: 2026, month: 3 }, now)).toEqual([{ year: 2026, month: 3 }]);
  });
  it("só o ano gera 12 meses", () => {
    const months = monthsOfPeriod({ year: 2025 }, now);
    expect(months).toHaveLength(12);
    expect(months[11]).toEqual({ year: 2025, month: 12 });
  });
});

describe("shortMonthLabel", () => {
  it("formata MM/AA", () => {
    expect(shortMonthLabel("2026-03")).toBe("03/26");
  });
});
