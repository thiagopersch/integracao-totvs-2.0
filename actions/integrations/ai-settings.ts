"use server"

import { z } from "zod"
import { updateTag } from "@/lib/cache-invalidate"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { aiSettingsService } from "@/services/ai-settings.service"
import { runAiToolCall } from "@/lib/ai"
import { AI_RETRY_MAX, AI_TIMEOUT_MAX_SECONDS, AI_TIMEOUT_MIN_SECONDS } from "@/lib/ai/types"
import type { AiClientConfig } from "@/lib/ai/types"

const providerSchema = z.enum(["ANTHROPIC", "OPENAI", "GEMINI"])
/** Empty turns the backup off; omitted keeps the stored value. */
const optionalModel = z
  .string()
  .trim()
  .max(100)
  .transform((v) => v || null)
  .nullish()

const aiSettingsSchema = z.object({
  provider: providerSchema,
  retryAttempts: z.coerce
    .number({ message: "Informe o número de tentativas" })
    .int("Tentativas deve ser um número inteiro")
    .min(1, "Mínimo de 1 tentativa")
    .max(AI_RETRY_MAX, `Máximo de ${AI_RETRY_MAX} tentativas`)
    .optional(),
  fallbackModel: optionalModel,
  fallbackProvider: z
    .union([providerSchema, z.literal("")])
    .transform((v) => v || null)
    .nullish(),
  fallbackProviderModel: optionalModel,
  fallbackApiKey: z.string().trim().max(500).optional(),
  model: z.string().trim().min(1, "Informe o modelo").max(100),
  apiKey: z.string().trim().max(500).optional(),
  enabled: z.boolean(),
  timeoutSeconds: z.coerce
    .number({ message: "Informe o tempo limite" })
    .int("Tempo limite deve ser um número inteiro de segundos")
    .min(AI_TIMEOUT_MIN_SECONDS, `Tempo limite mínimo de ${AI_TIMEOUT_MIN_SECONDS} s`)
    .max(AI_TIMEOUT_MAX_SECONDS, `Tempo limite máximo de ${AI_TIMEOUT_MAX_SECONDS} s (limite da plataforma)`),
})

export async function getAiSettings() {
  const { organizationId } = await requirePermission("ai_settings", "manage")
  const settings = await aiSettingsService.get(organizationId)
  if (!settings) return null
  // The API key is write-only: never sent back to the browser.
  return {
    provider: settings.provider,
    model: settings.model,
    enabled: settings.enabled,
    timeoutSeconds: settings.timeoutSeconds,
    hasApiKey: !!settings.apiKey,
    retryAttempts: settings.retryAttempts,
    fallbackModel: settings.fallbackModel,
    fallbackProvider: settings.fallbackProvider,
    fallbackProviderModel: settings.fallbackProviderModel,
    hasFallbackApiKey: !!settings.fallbackApiKey,
  }
}

export async function saveAiSettings(input: unknown) {
  const { organizationId, userId } = await requirePermission("ai_settings", "manage")
  const parsed = aiSettingsSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
  try {
    const { apiKey, fallbackApiKey, ...rest } = parsed.data
    await aiSettingsService.save(organizationId, {
      ...rest,
      apiKey: apiKey || undefined,
      fallbackApiKey: fallbackApiKey || undefined,
    })
    updateTag(`ai-settings:${organizationId}`)
    await auditService.log({
      action: "UPDATE",
      entity: "AiSettings",
      entityId: organizationId,
      organizationId,
      userId,
      newData: { ...rest, apiKeyChanged: !!apiKey, fallbackApiKeyChanged: !!fallbackApiKey },
    })
    return { success: true }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

/** Round-trip on every configured route, one by one: a backup only helps if it works by itself. */
export async function testAiSettings() {
  const { organizationId } = await requirePermission("ai_settings", "manage")
  try {
    const config = await aiSettingsService.getClientConfig(organizationId)
    if (!config) return { success: false, error: "Salve e ative a configuração antes de testar" }
    const { fallbacks = [], ...primary } = config
    const results = await Promise.all([primary, ...fallbacks.map((route) => ({ ...primary, ...route }))].map(testRoute))
    const summary = results.map((r) => r.summary).join(" · ")
    return results.every((r) => r.ok)
      ? { success: true, message: `Conexão OK — ${summary}` }
      : { success: false, error: summary }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

async function testRoute(config: AiClientConfig) {
  try {
    const result = await runAiToolCall(
      config,
      "Você é um verificador de conexão. Chame a ferramenta ping com ok=true.",
      [{ role: "user", content: "Teste de conexão." }],
      {
        name: "ping",
        description: "Confirma que a conexão funciona.",
        parameters: {
          type: "object",
          properties: { ok: { type: "boolean" } },
          required: ["ok"],
          additionalProperties: false,
        },
      }
    )
    const ok = !!result.toolInput || !!result.text
    return { ok, summary: `${config.model}: ${ok ? "OK" : "respondeu vazio"}` }
  } catch (error) {
    return { ok: false, summary: `${config.model}: ${(error as Error).message}` }
  }
}
