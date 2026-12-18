import { describe, expect, it } from "vitest";
import { messageTemplateSchema } from "@/schemas/message-template.schema";
import { blockTreeSchema } from "./block-schema";
import { MESSAGE_EVENTS, supportsUsageThresholds } from "./events";
import { extractVariableKeys } from "./interpolate";
import { messageModelById, messageModelGroups, messageModels } from "./models";
import { flattenVariables, variableGroupsForEvent } from "./variable-catalog";

describe("modelos pré-definidos", () => {
  it("têm ids únicos e cobrem todos os eventos", () => {
    const models = messageModels();
    expect(new Set(models.map((m) => m.id)).size).toBe(models.length);
    expect(new Set(models.map((m) => m.event))).toEqual(new Set(MESSAGE_EVENTS));
  });

  it("trazem os avisos de consumo de 80, 85, 90 e 100%", () => {
    const usage = messageModels().filter((m) => m.usageThresholds.length > 0);
    expect(usage.map((m) => m.usageThresholds)).toEqual([[80], [85], [90], [100]]);
    for (const model of usage) expect(supportsUsageThresholds(model.event, model.scope, model.channel)).toBe(true);
  });

  it("são aceitos pelo schema do template (como se fossem salvos)", () => {
    for (const model of messageModels()) {
      const result = messageTemplateSchema.safeParse({ ...model, name: model.name });
      expect(result.success, `${model.id}: ${result.success ? "" : result.error.issues[0]?.message}`).toBe(true);
      if (model.channel === "EMAIL") expect(blockTreeSchema.safeParse(model.content).success, model.id).toBe(true);
    }
  });

  it("só usam variáveis disponíveis para o evento e escopo do modelo", () => {
    for (const model of messageModels()) {
      const known = new Set(flattenVariables(variableGroupsForEvent(model.event, model.scope)).map((f) => f.key));
      const keys = extractVariableKeys(model.subject + JSON.stringify(model.content) + model.bodyText);
      for (const key of keys) expect(known, `${model.id}: ${key}`).toContain(key);
    }
  });

  it("editar a cópia nunca altera o modelo original", () => {
    const copy = messageModelById("contract-usage-80")!;
    copy.subject = "alterado";
    copy.usageThresholds.push(50);
    copy.content.length = 0;
    const original = messageModelById("contract-usage-80")!;
    expect(original.subject).not.toBe("alterado");
    expect(original.usageThresholds).toEqual([80]);
    expect(original.content.length).toBeGreaterThan(0);
  });

  it("agrupa para a galeria sem perder nenhum modelo", () => {
    const grouped = messageModelGroups().flatMap((g) => g.models);
    expect(grouped).toHaveLength(messageModels().length);
  });
});
