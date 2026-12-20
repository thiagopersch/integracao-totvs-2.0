import { z } from "zod";
import { AI_RETRY_MAX, AI_TIMEOUT_MAX_SECONDS, AI_TIMEOUT_MIN_SECONDS } from "@/lib/ai/types";

const provider = z.enum(["ANTHROPIC", "OPENAI", "GEMINI"], { message: "Selecione o provedor" });
const model = z.string().trim().min(1, "Informe o modelo").max(100);
const timeoutSeconds = z.coerce
  .number({ message: "Informe o tempo limite" })
  .int("Tempo limite deve ser um número inteiro de segundos")
  .min(AI_TIMEOUT_MIN_SECONDS, `Tempo limite mínimo de ${AI_TIMEOUT_MIN_SECONDS} s`)
  .max(AI_TIMEOUT_MAX_SECONDS, `Tempo limite máximo de ${AI_TIMEOUT_MAX_SECONDS} s (limite da plataforma)`);
const retryAttempts = z.coerce
  .number({ message: "Informe o número de tentativas" })
  .int("Tentativas deve ser um número inteiro")
  .min(1, "Mínimo de 1 tentativa")
  .max(AI_RETRY_MAX, `Máximo de ${AI_RETRY_MAX} tentativas`);
/** Not trimmed to nothing but blank: empty means "keep the saved key" (or reuse the provider's). */
const apiKey = z.string().trim().max(500).optional();

export const aiAssistantSchema = z.object({
  provider,
  model,
  apiKey,
  timeoutSeconds,
  retryAttempts,
  isActive: z.boolean().default(true),
});

/** What "Testar" needs: the same fields, plus the record being edited (its saved key is used when none is typed). */
export const aiAssistantTestSchema = z.object({
  id: z.string().uuid().optional(),
  provider,
  model,
  apiKey,
  timeoutSeconds,
  retryAttempts,
});

export type AiAssistantInput = z.output<typeof aiAssistantSchema>;
export type AiAssistantTestInput = z.output<typeof aiAssistantTestSchema>;
