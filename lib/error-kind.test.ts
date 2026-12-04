import { describe, expect, it } from "vitest";
import { classifyError, classifyErrorMessage, isPermissionDeniedMessage } from "./error-kind";

describe("isPermissionDeniedMessage", () => {
  it("recognizes TOTVS RM permission-denied wording", () => {
    expect(isPermissionDeniedMessage("Usuário sem permissão para acessar o DataServer EduPSAreaOfertadaData")).toBe(true);
    expect(isPermissionDeniedMessage("O usuário mestre não possui permissão de acesso ao sistema")).toBe(true);
    expect(isPermissionDeniedMessage("Acesso negado")).toBe(true);
    expect(isPermissionDeniedMessage("Permissão negada para executar a operação")).toBe(true);
    expect(isPermissionDeniedMessage("Access is denied.")).toBe(true);
  });

  it("ignores unrelated errors", () => {
    expect(isPermissionDeniedMessage("Object reference not set to an instance of an object.")).toBe(false);
    expect(isPermissionDeniedMessage("Timeout of 30000ms exceeded")).toBe(false);
    expect(isPermissionDeniedMessage(null)).toBe(false);
  });
});

describe("classifyError", () => {
  it("maps HTTP 403 to permission and 401 to auth", () => {
    expect(classifyError({ response: { status: 403 } })).toBe("permission");
    expect(classifyError({ response: { status: 401 } })).toBe("auth");
  });
});

describe("classifyErrorMessage", () => {
  it.each([
    ["timeout of 30000ms exceeded", "timeout"],
    ["Autenticação HTTP rejeitada pelo TOTVS (usuário/senha do TBC inválidos) [wsDataServer]", "auth"],
    ["TOTVS retornou HTTP 404 (não retentado): Request failed with status code 404", "http"],
    ["Você não está autorizado a utilizar esta funcionalidade", "permission"],
    ["connect ECONNREFUSED 10.0.0.1:8051", "connection"],
    ["Object reference not set to an instance of an object.", "unknown"],
  ])("classifies %s", (message, kind) => {
    expect(classifyErrorMessage(message)).toBe(kind)
  })
})
