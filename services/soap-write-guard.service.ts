import { hasPermission } from "@/lib/permissions"
import { isSoapWriteMethod } from "@/lib/soap/write-methods"
import { securitySettingsService } from "@/services/security-settings.service"

/** Why this person may not run this method, or null. Only applies while the admin requires it. */
export async function soapWriteProblem(permissions: string[], method: string, organizationId: string): Promise<string | null> {
  if (!isSoapWriteMethod(method)) return null
  const { soapWriteRequiresPermission } = await securitySettingsService.get(organizationId)
  if (!soapWriteRequiresPermission || hasPermission(permissions, "soap", "write")) return null
  return "Sem permissão para gravar, excluir ou executar processos no RM. Peça ao administrador a permissão “Gravar e executar no RM”."
}
