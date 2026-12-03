import { describe, expect, it } from "vitest";
import { createDataSourceSchema, updateDataSourceSchema } from "./data-source.schema";
import { createDataSourceCategorySchema } from "./data-source-category.schema";

const valid = { categoryId: "c1", title: "Framework TOTVS", link: "https://tdn.totvs.com/display/public/framework/Home" };

describe("createDataSourceSchema", () => {
  it("aceita uma fonte válida e aplica os padrões", () => {
    const parsed = createDataSourceSchema.parse(valid);
    expect(parsed.status).toBe(true);
    expect(parsed.includeChildren).toBe(true);
    expect(parsed.origin).toBe("LINK");
  });

  it("rejeita link que não é http(s)", () => {
    expect(createDataSourceSchema.safeParse({ ...valid, link: "ftp://tdn.totvs.com/a" }).success).toBe(false);
    expect(createDataSourceSchema.safeParse({ ...valid, link: "javascript:alert(1)" }).success).toBe(false);
    expect(createDataSourceSchema.safeParse({ ...valid, link: "tdn.totvs.com" }).success).toBe(false);
  });

  it("rejeita link com usuário ou senha embutidos", () => {
    expect(createDataSourceSchema.safeParse({ ...valid, link: "https://user:pass@tdn.totvs.com/a" }).success).toBe(false);
  });

  it("exige categoria e título", () => {
    expect(createDataSourceSchema.safeParse({ ...valid, categoryId: "" }).success).toBe(false);
    expect(createDataSourceSchema.safeParse({ ...valid, title: "a" }).success).toBe(false);
  });
});

describe("updateDataSourceSchema", () => {
  it("aceita atualização parcial", () => {
    expect(updateDataSourceSchema.safeParse({ title: "Novo título" }).success).toBe(true);
  });
});

describe("createDataSourceCategorySchema", () => {
  it("exige nome com no mínimo 2 caracteres", () => {
    expect(createDataSourceCategorySchema.safeParse({ name: "a" }).success).toBe(false);
    expect(createDataSourceCategorySchema.safeParse({ name: "TDN" }).success).toBe(true);
  });
});
