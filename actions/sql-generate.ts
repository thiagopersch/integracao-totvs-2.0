"use server"

import { z } from "zod"
import { requirePermission } from "@/lib/rbac"
import { rateLimit } from "@/lib/rate-limiter"
import { auditService } from "@/services/audit.service"
import { sqlGenerateService } from "@/services/sql-generate.service"

const schema = z.object({
  question: z.string().trim().min(10, "Descreva melhor a pergunta").max(1000),
  tables: z.array(z.string().max(128)).min(1, "Escolha ao menos uma tabela").max(6, "No máximo 6 tabelas"),
})

export async function generateSql(input: z.input<typeof schema>) {
  const { organizationId, userId } = await requirePermission("sql_assistant", "manage")
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }
  if (!(await rateLimit(`sql-generate:${userId}`, 60_000, 6)).allowed) {
    return { success: false as const, error: "Muitos pedidos seguidos. Aguarde um minuto." }
  }
  try {
    const result = await sqlGenerateService.generate(organizationId, parsed.data.question, parsed.data.tables)
    await auditService.log({ action: "CREATE", entity: "SqlGeneration", entityId: userId, newData: parsed.data, notify: false })
    return { success: true as const, ...result }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
