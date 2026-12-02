import { describe, expect, it } from "vitest";
import { createExpenseSchema, updateExpenseSchema } from "./expense.schema";

const valid = { category: "Licenças", description: "Licença anual", amount: 1500.5, period: "2026-12" };

describe("createExpenseSchema", () => {
  it("aceita uma despesa geral (sem cliente)", () => {
    expect(createExpenseSchema.safeParse(valid).success).toBe(true);
  });

  it("converte o valor vindo do formulário (string)", () => {
    const parsed = createExpenseSchema.parse({ ...valid, amount: "250.75" });
    expect(parsed.amount).toBe(250.75);
  });

  it("rejeita valor zero ou negativo", () => {
    expect(createExpenseSchema.safeParse({ ...valid, amount: 0 }).success).toBe(false);
    expect(createExpenseSchema.safeParse({ ...valid, amount: -10 }).success).toBe(false);
  });

  it("rejeita mês fora do formato YYYY-MM", () => {
    expect(createExpenseSchema.safeParse({ ...valid, period: "2026-13" }).success).toBe(false);
    expect(createExpenseSchema.safeParse({ ...valid, period: "12/2026" }).success).toBe(false);
  });

  it("exige categoria e descrição", () => {
    expect(createExpenseSchema.safeParse({ ...valid, category: "  " }).success).toBe(false);
    expect(createExpenseSchema.safeParse({ ...valid, description: "" }).success).toBe(false);
  });
});

describe("updateExpenseSchema", () => {
  it("aceita atualização parcial", () => {
    expect(updateExpenseSchema.safeParse({ amount: 10 }).success).toBe(true);
  });
});
