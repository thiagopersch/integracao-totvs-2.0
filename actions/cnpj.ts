"use server"

import { getRequestContext } from "@/lib/tenant"
import { hasPermission } from "@/lib/permissions"
import { rateLimit } from "@/lib/rate-limiter"
import { toCompanyData } from "@/lib/cnpj-lookup"
import { securitySettingsService } from "@/services/security-settings.service"

async function canEditClients() {
  const ctx = await getRequestContext()
  const allowed = hasPermission(ctx.permissions, "clients", "create") || hasPermission(ctx.permissions, "clients", "update")
  return allowed ? ctx : null
}

export async function isCnpjLookupEnabled() {
  const ctx = await canEditClients()
  return !!ctx && (await securitySettingsService.get(ctx.organizationId)).cnpjLookupEnabled
}

export async function lookupCnpj(document: string) {
  const ctx = await canEditClients()
  if (!ctx || !(await securitySettingsService.get(ctx.organizationId)).cnpjLookupEnabled) {
    return { success: false as const, error: "Consulta de CNPJ indisponível" }
  }
  const digits = String(document).replace(/\D/g, "")
  if (digits.length !== 14) return { success: false as const, error: "Informe um CNPJ com 14 números" }
  if (!(await rateLimit(`cnpj:${ctx.userId}`, 60_000, 10)).allowed) {
    return { success: false as const, error: "Muitas consultas seguidas. Aguarde um minuto." }
  }
  try {
    const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`, {
      // The service refuses the runtime's default agent; identify the application.
      headers: { "User-Agent": "integracao-totvs/2.0" },
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 404) return { success: false as const, error: "CNPJ não encontrado" }
    if (!response.ok) return { success: false as const, error: "O serviço de CNPJ não respondeu. Tente mais tarde." }
    return { success: true as const, company: toCompanyData((await response.json()) as Record<string, unknown>) }
  } catch {
    return { success: false as const, error: "O serviço de CNPJ não respondeu. Tente mais tarde." }
  }
}
