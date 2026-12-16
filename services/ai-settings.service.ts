import { decryptSecret, encryptUserSecret } from "@/lib/secret-box";
import { prisma } from "@/lib/prisma";
import { AI_TIMEOUT_MAX_SECONDS, AI_TIMEOUT_MIN_SECONDS, type AiClientConfig, type AiProviderId, type AiRoute } from "@/lib/ai/types";

export interface AiSettingsInput {
  provider: AiProviderId;
  model: string;
  /** Omit/empty to keep the stored key (same convention as the SMTP password). */
  apiKey?: string;
  enabled: boolean;
  timeoutSeconds: number;
  // Backup settings: omitted keeps what is stored (the mobile app doesn't send them), null turns it off.
  retryAttempts?: number;
  fallbackModel?: string | null;
  fallbackProvider?: AiProviderId | null;
  fallbackProviderModel?: string | null;
  /** Omit/empty to keep the stored key. */
  fallbackApiKey?: string;
}

/** A backup key that can't be decrypted only disables that route, never the primary. */
function tryDecrypt(value: string): string | null {
  try {
    return decryptSecret(value);
  } catch {
    console.warn("[ai] stored backup API key is unreadable — save it again in the settings");
    return null;
  }
}

export const aiSettingsService = {
  async get(organizationId: string) {
    return prisma.aiSettings.findUnique({ where: { organizationId } });
  },

  /** Decrypted config for a call, or null when the assistant isn't configured/enabled. */
  async getClientConfig(organizationId: string): Promise<AiClientConfig | null> {
    const settings = await this.get(organizationId);
    if (!settings || !settings.enabled) return null;
    let apiKey: string;
    try {
      apiKey = decryptSecret(settings.apiKey);
    } catch {
      // Usually the encryption key changed since the key was saved — re-saving re-encrypts it.
      throw new Error(
        "Não foi possível ler a chave de API salva (CREDENTIALS_ENCRYPTION_KEY mudou?) — informe a chave novamente e salve."
      );
    }
    const fallbacks: AiRoute[] = [];
    if (settings.fallbackModel && settings.fallbackModel !== settings.model) {
      fallbacks.push({ provider: settings.provider, model: settings.fallbackModel, apiKey });
    }
    const { fallbackProvider, fallbackProviderModel, fallbackApiKey } = settings;
    if (fallbackProvider && fallbackProvider !== settings.provider && fallbackProviderModel && fallbackApiKey) {
      const key = tryDecrypt(fallbackApiKey);
      if (key) fallbacks.push({ provider: fallbackProvider, model: fallbackProviderModel, apiKey: key });
    }
    return {
      retryAttempts: settings.retryAttempts,
      fallbacks,
      provider: settings.provider,
      model: settings.model,
      apiKey,
      // Past the route's maxDuration the platform would cut the request before our own message.
      timeoutSeconds: Math.min(Math.max(settings.timeoutSeconds, AI_TIMEOUT_MIN_SECONDS), AI_TIMEOUT_MAX_SECONDS),
    };
  },

  async save(organizationId: string, input: AiSettingsInput) {
    const existing = await this.get(organizationId);
    // A new provider needs its own key — the stored one belongs to the previous provider.
    if ((!existing || existing.provider !== input.provider) && !input.apiKey) {
      throw new Error("Informe a chave de API do provedor");
    }
    const { fallbackProvider } = input;
    if (fallbackProvider) {
      if (fallbackProvider === input.provider) throw new Error("O provedor reserva precisa ser diferente do principal");
      if (!input.fallbackProviderModel) throw new Error("Informe o modelo do provedor reserva");
      if (existing?.fallbackProvider !== fallbackProvider && !input.fallbackApiKey) {
        throw new Error("Informe a chave de API do provedor reserva");
      }
    }
    // Turning the backup provider off also discards its key.
    const fallbackKey =
      fallbackProvider === null
        ? { fallbackApiKey: null }
        : input.fallbackApiKey
          ? { fallbackApiKey: encryptUserSecret(input.fallbackApiKey) }
          : {};
    const data = {
      retryAttempts: input.retryAttempts,
      fallbackModel: input.fallbackModel,
      fallbackProvider,
      fallbackProviderModel: fallbackProvider === null ? null : input.fallbackProviderModel,
      ...fallbackKey,
      provider: input.provider,
      model: input.model,
      enabled: input.enabled,
      timeoutSeconds: input.timeoutSeconds,
    };
    return prisma.aiSettings.upsert({
      where: { organizationId },
      update: { ...data, ...(input.apiKey ? { apiKey: encryptUserSecret(input.apiKey) } : {}) },
      create: { ...data, organizationId, apiKey: encryptUserSecret(input.apiKey!) },
    });
  },
};
