import { describe, expect, it } from "vitest";
import { splitContractHours } from "./contract-excess";

const minutes = (entries: Record<string, number>) => new Map(Object.entries(entries));

describe("splitContractHours", () => {
  it("sem excesso: todas as horas são normais", () => {
    const r = splitContractHours({ contractedHours: 20, extraHours: 0, linkedAnalystIds: ["a"], minutesByAnalyst: minutes({ a: 600 }) });
    expect(r.get("a")).toEqual({ hoursWorked: 10, excessHours: 0 });
  });

  it("horas acima da franquia viram excedente", () => {
    const r = splitContractHours({ contractedHours: 10, extraHours: 0, linkedAnalystIds: ["a"], minutesByAnalyst: minutes({ a: 720 }) });
    expect(r.get("a")).toEqual({ hoursWorked: 12, excessHours: 2 });
  });

  it("horas extras compradas aumentam a franquia", () => {
    const r = splitContractHours({ contractedHours: 10, extraHours: 2, linkedAnalystIds: ["a"], minutesByAnalyst: minutes({ a: 720 }) });
    expect(r.get("a")?.excessHours).toBe(0);
  });

  it("o excedente é rateado pela participação de cada analista", () => {
    const r = splitContractHours({ contractedHours: 10, extraHours: 0, linkedAnalystIds: ["a", "b"], minutesByAnalyst: minutes({ a: 600, b: 300 }) });
    // 15h usadas, 5h de excedente: a (10h = 2/3) fica com 3,33h, b com 1,67h
    expect(r.get("a")).toEqual({ hoursWorked: 10, excessHours: 3.33 });
    expect(r.get("b")).toEqual({ hoursWorked: 5, excessHours: 1.67 });
  });

  it("ignora quem não está vinculado ao contrato e inclui vinculado sem horas", () => {
    const r = splitContractHours({ contractedHours: 10, extraHours: 0, linkedAnalystIds: ["a", "c"], minutesByAnalyst: minutes({ a: 60, x: 9999 }) });
    expect(r.has("x")).toBe(false);
    expect(r.get("c")).toEqual({ hoursWorked: 0, excessHours: 0 });
  });
});
