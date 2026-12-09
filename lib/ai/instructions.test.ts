import { describe, expect, it } from "vitest";
import { AI_INSTRUCTION_BLOCKS, getInstructionBlock } from "./instruction-registry";
import {
  buildInstructionSet,
  canDeactivate,
  findPlaceholders,
  previewPrompt,
  renderPlaceholders,
  validateInstructionText,
  type InstructionRow,
} from "./instructions";

const row = (over: Partial<InstructionRow>): InstructionRow => ({
  key: null,
  title: "Regra",
  content: "texto",
  usage: "ASSISTANT",
  position: 1,
  status: true,
  ...over,
});

describe("registry", () => {
  it("has unique keys, texts and only declared placeholders", () => {
    const keys = AI_INSTRUCTION_BLOCKS.map((b) => b.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const b of AI_INSTRUCTION_BLOCKS) {
      expect(b.content.trim(), b.key).not.toBe("");
      expect(findPlaceholders(b.content).every((p) => (b.placeholders ?? []).includes(p)), b.key).toBe(true);
      expect((b.required ?? []).every((p) => findPlaceholders(b.content).includes(p)), b.key).toBe(true);
    }
  });
});

describe("renderPlaceholders", () => {
  it("fills known variables and leaves the others as typed", () => {
    expect(renderPlaceholders("No máximo {{maxRecords}} e {{ other }}", { maxRecords: 40 })).toBe("No máximo 40 e {{ other }}");
  });
});

describe("buildInstructionSet", () => {
  it("uses the default text when the organization has no row", () => {
    const set = buildInstructionSet([]);
    expect(set.text("assistant.persona")).toBe(getInstructionBlock("assistant.persona")!.content);
    expect(set.text("assistant.record-limit", { maxRecords: 40 })).toBe("- No máximo 40 registros por resposta.");
    expect(set.text("unknown.key")).toBe("");
    expect(set.custom("ASSISTANT")).toBe("");
  });

  it("uses the organization's edited text, and none when a behavior block is switched off", () => {
    const set = buildInstructionSet([
      row({ key: "assistant.persona", content: "Sou outro", position: 10 }),
      row({ key: "assistant.questions", status: false }),
    ]);
    expect(set.text("assistant.persona")).toBe("Sou outro");
    expect(set.text("assistant.questions")).toBe("");
  });

  it("never switches off a tool or entity block", () => {
    const set = buildInstructionSet([row({ key: "tool.search_docs", content: "Busca docs", status: false })]);
    expect(set.text("tool.search_docs")).toBe("Busca docs");
    expect(canDeactivate(getInstructionBlock("tool.search_docs")!)).toBe(false);
    expect(canDeactivate(getInstructionBlock("assistant.persona")!)).toBe(true);
  });

  it("orders the active custom instructions and routes them by usage", () => {
    const set = buildInstructionSet([
      row({ title: "B", content: "segunda", position: 20 }),
      row({ title: "A", content: "primeira", position: 10, usage: "GENERAL" }),
      row({ title: "Inativa", content: "x", status: false }),
      row({ title: "SQL", content: "so sql", usage: "SQL_DOCS" }),
      row({ title: "Web", content: "so web", usage: "WEB_SEARCH" }),
    ]);
    expect(set.custom("ASSISTANT")).toBe("A:\nprimeira\n\nB:\nsegunda");
    expect(set.custom("SQL_DOCS")).toBe("SQL:\nso sql\n\nA:\nprimeira");
    // General instructions never reach the web search call.
    expect(set.custom("WEB_SEARCH")).toBe("Web:\nso web");
  });
});

describe("validateInstructionText", () => {
  it("rejects variables the block does not have", () => {
    expect(validateInstructionText("assistant.record-limit", "Até {{maxRecords}}")).toBeNull();
    expect(validateInstructionText("assistant.record-limit", "Até {{foo}}")).toContain("{{foo}}");
    expect(validateInstructionText(null, "usa {{maxRecords}}")).toContain("não aceita variáveis");
    expect(validateInstructionText(null, "texto simples")).toBeNull();
  });

  it("requires the placeholder the system depends on", () => {
    expect(validateInstructionText("web_search.system", "Responda NADA_ENCONTRADO")).toContain("{{notFound}}");
    expect(validateInstructionText("web_search.system", "Se nada, responda {{notFound}}")).toBeNull();
  });

  it("rejects an unknown block", () => {
    expect(validateInstructionText("nope", "x")).toBe("Bloco desconhecido");
  });
});

describe("previewPrompt", () => {
  it("shows the active text and marks where live data goes", () => {
    const set = buildInstructionSet([row({ title: "Estilo", content: "Sempre formal" })]);
    const chat = previewPrompt(set, "ASSISTANT");
    expect(chat).toContain("Estilo:\nSempre formal");
    expect(chat).toContain("[ENTIDADES");
    expect(chat).toContain("No máximo 40 registros");
    expect(previewPrompt(set, "SQL_DOCS")).toContain("RB-34");
    expect(previewPrompt(set, "WEB_SEARCH")).toContain("NADA_ENCONTRADO");
  });
});
