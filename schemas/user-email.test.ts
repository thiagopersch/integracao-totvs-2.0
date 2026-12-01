import { describe, expect, it } from "vitest";
import { createUserSchema, updateUserSchema } from "@/schemas/user.schema";
import { loginSchema } from "@/schemas/auth.schema";

const account = { name: "João", password: "Abcdef#123", role: "USER" as const };

describe("user e-mail", () => {
  it("is saved trimmed and in lowercase", () => {
    expect(createUserSchema.parse({ ...account, email: "  Joao.Silva@Example.COM " }).email).toBe("joao.silva@example.com");
    expect(updateUserSchema.parse({ email: "Joao@Example.com" }).email).toBe("joao@example.com");
    expect(updateUserSchema.parse({}).email).toBeUndefined();
  });

  it("still rejects an invalid address", () => {
    expect(createUserSchema.safeParse({ ...account, email: "joao" }).success).toBe(false);
  });

  it("keeps the typed case at login, only trimming (authService.login resolves the case)", () => {
    expect(loginSchema.parse({ email: " Joao@Example.com ", password: "123456" }).email).toBe("Joao@Example.com");
  });
});
