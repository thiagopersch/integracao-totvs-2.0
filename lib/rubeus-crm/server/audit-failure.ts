import { logger } from "@/lib/logger"

/** The query already happened: a failed audit record must not fail it, but must not vanish either. */
export function logCrmAuditFailure(error: unknown) {
  logger.warn("Consulta ao CRM sem registro de auditoria", { error: (error as Error).message })
}
