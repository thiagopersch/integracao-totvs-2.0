import { activeFirst } from "@/lib/list-order"
import { decryptSecret, encryptUserSecret } from "@/lib/secret-box"
import { prisma } from "@/lib/prisma"
import { safeOrderBy } from "@/lib/sort"
import {
  AI_TIMEOUT_MAX_SECONDS,
  AI_TIMEOUT_MIN_SECONDS,
  type AiClientConfig,
  type AiProviderId,
  type AiRoute,
} from "@/lib/ai/types"
import type { Prisma } from "@/generated/prisma/client"
import type { ListParams } from "@/types/common"

/**
 * The organization's AI assistants (Configurações > Assistente IA): each one a provider, a model and
 * its own key. The active ones are tried in `priority` order — the first that answers serves the
 * request, the others are the backups (lib/ai/fallback.ts). Keys are AES-256-GCM encrypted and leave
 * the database only through `getClientConfig` / `routeForTest`, straight into a provider call: lists,
 * audit snapshots and every response carry `hasApiKey` instead.
 */

const SORTABLE_FIELDS = new Set(["provider", "model", "priority", "timeoutSeconds", "retryAttempts", "isActive", "lastCheckedAt", "createdAt"])

/** Columns safe to show — the key is not among them. */
const viewSelect = {
  id: true,
  provider: true,
  model: true,
  isActive: true,
  priority: true,
  timeoutSeconds: true,
  retryAttempts: true,
  lastCheckedAt: true,
  lastError: true,
  createdAt: true,
} satisfies Prisma.AiAssistantConfigSelect

type Row = Prisma.AiAssistantConfigGetPayload<{ select: typeof viewSelect }>
export type AiAssistantView = Row & { hasApiKey: true; /** 1 = principal, 2+ = reservas, null = inactive. */ position: number | null }

/** What a save (or a test) is about. `apiKey` blank keeps the saved one. */
export interface AiAssistantFields {
  provider: AiProviderId
  model: string
  apiKey?: string
  timeoutSeconds: number
  retryAttempts: number
}

export interface AiAssistantSaveInput extends AiAssistantFields {
  isActive: boolean
}

const ORDER: Prisma.AiAssistantConfigOrderByWithRelationInput[] = [{ priority: "asc" }, { createdAt: "asc" }]

function toRoute(row: { provider: AiProviderId; model: string; timeoutSeconds: number; retryAttempts: number }, apiKey: string): AiRoute {
  return { provider: row.provider, model: row.model, apiKey, retryAttempts: row.retryAttempts, routeTimeoutSeconds: row.timeoutSeconds }
}

/** An unreadable key only drops its own assistant, never the others. */
function tryDecrypt(value: string): string | null {
  try {
    return decryptSecret(value)
  } catch {
    console.warn("[ai] a stored assistant key is unreadable — save it again in the settings")
    return null
  }
}

const UNREADABLE_KEY =
  "Não foi possível ler a chave de API salva (CREDENTIALS_ENCRYPTION_KEY mudou?) — informe a chave novamente e salve."

/** Does saving `input` over `existing` change what the provider is asked? Then it has to be tested first. */
export function needsVerification(
  existing: { provider: AiProviderId; model: string } | null,
  input: Pick<AiAssistantFields, "provider" | "model" | "apiKey">
) {
  if (!existing) return true
  return existing.provider !== input.provider || existing.model.trim() !== input.model.trim() || !!input.apiKey
}

export const aiSettingsService = {
  /** Active assistants in rotation order, as the "Posição" column shows them. */
  async activeOrder(organizationId: string) {
    return prisma.aiAssistantConfig.findMany({ where: { organizationId, isActive: true }, orderBy: ORDER, select: { id: true } })
  },

  async list(params: ListParams, organizationId: string) {
    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const { status, provider } = params.filters ?? {}
    const where: Prisma.AiAssistantConfigWhereInput = {
      organizationId,
      ...(status === "active" ? { isActive: true } : status === "inactive" ? { isActive: false } : {}),
      ...(provider === "ANTHROPIC" || provider === "OPENAI" || provider === "GEMINI" ? { provider } : {}),
      ...(params.search ? { model: { contains: params.search, mode: "insensitive" } } : {}),
    }
    const orderBy: Prisma.AiAssistantConfigOrderByWithRelationInput[] =
      params.sort && SORTABLE_FIELDS.has(params.sort.field) ? [safeOrderBy(params.sort), { createdAt: "asc" }] : ORDER
    const [rows, total, active] = await Promise.all([
      prisma.aiAssistantConfig.findMany({ where, orderBy: activeFirst("isActive", orderBy, params.sort), skip: (page - 1) * pageSize, take: pageSize, select: viewSelect }),
      prisma.aiAssistantConfig.count({ where }),
      this.activeOrder(organizationId),
    ])
    const position = new Map(active.map((row, index) => [row.id, index + 1]))
    return {
      activeCount: active.length,
      data: rows.map((row): AiAssistantView => ({ ...row, hasApiKey: true, position: position.get(row.id) ?? null })),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    }
  },

  async getRow(id: string, organizationId: string) {
    const row = await prisma.aiAssistantConfig.findFirst({ where: { id, organizationId }, select: viewSelect })
    if (!row) throw new Error("Assistente não encontrado")
    return row
  },

  /** Providers that already have a saved key — a new assistant of one of them doesn't ask for it again. */
  async providersWithKey(organizationId: string): Promise<AiProviderId[]> {
    const rows = await prisma.aiAssistantConfig.findMany({ where: { organizationId }, distinct: ["provider"], select: { provider: true } })
    return rows.map((row) => row.provider)
  },

  /** The saved (encrypted) key of another assistant of the same provider, for reuse. */
  async reusableKey(organizationId: string, provider: AiProviderId, exceptId?: string) {
    const row = await prisma.aiAssistantConfig.findFirst({
      where: { organizationId, provider, ...(exceptId ? { id: { not: exceptId } } : {}) },
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      select: { apiKey: true },
    })
    return row?.apiKey ?? null
  },

  async assertUnique(organizationId: string, provider: AiProviderId, model: string, exceptId?: string) {
    const clash = await prisma.aiAssistantConfig.findFirst({
      where: { organizationId, provider, model: { equals: model, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    })
    if (clash) throw new Error("Já existe um assistente com este provedor e modelo")
  },

  /** New assistants go to the end of the rotation. */
  async create(input: AiAssistantSaveInput, organizationId: string) {
    await this.assertUnique(organizationId, input.provider, input.model)
    const apiKey = input.apiKey ? encryptUserSecret(input.apiKey) : await this.reusableKey(organizationId, input.provider)
    if (!apiKey) throw new Error("Informe a chave de API do provedor")
    const last = await prisma.aiAssistantConfig.aggregate({ where: { organizationId }, _max: { priority: true } })
    const row = await prisma.aiAssistantConfig.create({
      data: {
        organizationId,
        provider: input.provider,
        model: input.model,
        apiKey,
        isActive: input.isActive,
        priority: (last._max.priority ?? -1) + 1,
        timeoutSeconds: input.timeoutSeconds,
        retryAttempts: input.retryAttempts,
      },
      select: viewSelect,
    })
    return row
  },

  /** Changing only the model (or the limits) keeps the saved key; a different provider needs its own. */
  async update(id: string, input: AiAssistantSaveInput, organizationId: string) {
    const existing = await this.getRow(id, organizationId)
    await this.assertUnique(organizationId, input.provider, input.model, id)
    const providerChanged = existing.provider !== input.provider
    let apiKey: string | undefined
    if (input.apiKey) apiKey = encryptUserSecret(input.apiKey)
    else if (providerChanged) {
      const reused = await this.reusableKey(organizationId, input.provider, id)
      if (!reused) throw new Error("Ao trocar o provedor, informe a chave de API dele")
      apiKey = reused
    }
    const verificationReset = needsVerification(existing, input) ? { lastCheckedAt: null, lastError: null } : {}
    return prisma.aiAssistantConfig.update({
      where: { id },
      data: {
        provider: input.provider,
        model: input.model,
        isActive: input.isActive,
        timeoutSeconds: input.timeoutSeconds,
        retryAttempts: input.retryAttempts,
        ...(apiKey ? { apiKey } : {}),
        ...verificationReset,
      },
      select: viewSelect,
    })
  },

  async setActive(id: string, isActive: boolean, organizationId: string) {
    await this.getRow(id, organizationId)
    return prisma.aiAssistantConfig.update({ where: { id }, data: { isActive }, select: viewSelect })
  },

  /** Hard delete: nothing references an assistant, and its key must not outlive it. */
  async remove(id: string, organizationId: string) {
    const existing = await this.getRow(id, organizationId)
    await prisma.aiAssistantConfig.delete({ where: { id } })
    return existing
  },

  /** Swaps the position with the neighbour in the rotation (all assistants, active or not). */
  async move(id: string, direction: "up" | "down", organizationId: string) {
    const all = await prisma.aiAssistantConfig.findMany({ where: { organizationId }, orderBy: ORDER, select: { id: true } })
    const from = all.findIndex((row) => row.id === id)
    if (from < 0) throw new Error("Assistente não encontrado")
    const to = direction === "up" ? from - 1 : from + 1
    if (to < 0 || to >= all.length) return
    const order = all.map((row) => row.id)
    ;[order[from], order[to]] = [order[to], order[from]]
    // Renumbered from 0 so ties and gaps can't make the swap a no-op.
    await prisma.$transaction(order.map((rowId, priority) => prisma.aiAssistantConfig.update({ where: { id: rowId }, data: { priority } })))
  },

  /** Outcome of the last test (null error = worked). The message never holds a key. */
  async recordCheck(id: string, organizationId: string, error: string | null) {
    await prisma.aiAssistantConfig.updateMany({
      where: { id, organizationId },
      data: { lastCheckedAt: new Date(), lastError: error ? error.slice(0, 300) : null },
    })
  },

  /**
   * The route a test runs on, with a readable key: the typed one, else the saved key of the record
   * being edited (same provider), else another assistant's of that provider.
   */
  async routeForTest(input: AiAssistantFields & { id?: string }, organizationId: string): Promise<AiClientConfig> {
    let stored: string | null = null
    if (!input.apiKey) {
      if (input.id) {
        const own = await prisma.aiAssistantConfig.findFirst({ where: { id: input.id, organizationId }, select: { provider: true, apiKey: true } })
        if (own?.provider === input.provider) stored = own.apiKey
      }
      stored ??= await this.reusableKey(organizationId, input.provider, input.id)
      if (!stored) throw new Error("Informe a chave de API do provedor")
    }
    let apiKey: string
    if (input.apiKey) apiKey = input.apiKey
    else {
      const plain = tryDecrypt(stored!)
      if (!plain) throw new Error(UNREADABLE_KEY)
      apiKey = plain
    }
    return {
      provider: input.provider,
      model: input.model,
      apiKey,
      retryAttempts: input.retryAttempts,
      routeTimeoutSeconds: input.timeoutSeconds,
      timeoutSeconds: input.timeoutSeconds,
    }
  },

  /** Decrypted config for a call, or null when no assistant is active. The first readable one leads, the rest are the backups. */
  async getClientConfig(organizationId: string): Promise<AiClientConfig | null> {
    const rows = await prisma.aiAssistantConfig.findMany({ where: { organizationId, isActive: true }, orderBy: ORDER })
    if (!rows.length) return null
    const routes: (AiRoute & { timeoutSeconds: number })[] = []
    for (const row of rows) {
      const apiKey = tryDecrypt(row.apiKey)
      if (apiKey) routes.push({ ...toRoute(row, apiKey), timeoutSeconds: row.timeoutSeconds })
    }
    if (!routes.length) throw new Error(UNREADABLE_KEY)
    const [primary, ...fallbacks] = routes
    // The chain may use the time of every route, but past the route's maxDuration the platform would cut the request before our own message.
    const total = routes.reduce((sum, route) => sum + route.timeoutSeconds, 0)
    return {
      provider: primary.provider,
      model: primary.model,
      apiKey: primary.apiKey,
      retryAttempts: primary.retryAttempts,
      routeTimeoutSeconds: primary.routeTimeoutSeconds,
      timeoutSeconds: Math.min(Math.max(total, AI_TIMEOUT_MIN_SECONDS), AI_TIMEOUT_MAX_SECONDS),
      fallbacks: fallbacks.map(({ timeoutSeconds: _own, ...route }) => route), // eslint-disable-line @typescript-eslint/no-unused-vars
    }
  },
}
