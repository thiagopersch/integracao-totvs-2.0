"use server"

import { updateTag } from "@/lib/cache-invalidate"
import { aiInstructionService } from "@/services/ai-instruction.service"
import { auditService } from "@/services/audit.service"
import { aiInstructionSchema } from "@/schemas/ai-instruction.schema"
import { getInstructionSet } from "@/queries/ai-instructions"
import { AI_INSTRUCTION_USAGES, type AiInstructionUsageId } from "@/lib/ai/instruction-registry"
import { previewPrompt } from "@/lib/ai/instructions"
import { requirePermission } from "@/lib/rbac"
import { formatBlockingReferences } from "@/lib/entity-relations"

const guard = () => requirePermission("ai_settings", "manage")

/** Runs a mutation, refreshing the admin list and the prompts that read the instructions. */
async function run<T>(mutation: () => Promise<T>) {
  try {
    const data = await mutation()
    updateTag("aiInstructions")
    return { success: true as const, data }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function saveAiInstruction(input: unknown, id?: string) {
  const { organizationId } = await guard()
  const parsed = aiInstructionSchema.safeParse(input)
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0].message }

  return run(async () => {
    const old = id ? await aiInstructionService.getById(id, organizationId) : null
    const entity = id
      ? await aiInstructionService.update(id, parsed.data, organizationId)
      : await aiInstructionService.create(parsed.data, organizationId)
    await auditService.log({
      action: id ? "UPDATE" : "CREATE",
      entity: "AiInstruction",
      entityId: entity.id,
      oldData: old ? { key: old.key, title: old.title, usage: old.usage, status: old.status, content: old.content } : undefined,
      newData: { key: entity.key, title: entity.title, usage: entity.usage, status: entity.status, content: entity.content },
    })
  })
}

export async function deleteAiInstruction(id: string) {
  const { organizationId } = await guard()
  return run(async () => {
    const old = await aiInstructionService.softDelete(id, organizationId)
    await auditService.log({ action: "DELETE", entity: "AiInstruction", entityId: id, oldData: { title: old.title, usage: old.usage } })
  })
}

export async function restoreAiInstruction(id: string) {
  const { organizationId } = await guard()
  return run(async () => {
    await aiInstructionService.restore(id, organizationId)
    await auditService.log({ action: "RESTORE", entity: "AiInstruction", entityId: id })
  })
}

export async function setAiInstructionStatus(id: string, status: boolean) {
  const { organizationId } = await guard()
  return run(async () => {
    await aiInstructionService.setStatus(id, status, organizationId)
    await auditService.log({ action: status ? "ACTIVATE" : "DEACTIVATE", entity: "AiInstruction", entityId: id })
  })
}

/** Puts a system block back to the default text of the code. */
export async function restoreAiInstructionDefault(id: string) {
  const { organizationId } = await guard()
  return run(async () => {
    const entity = await aiInstructionService.restoreDefault(id, organizationId)
    await auditService.log({ action: "UPDATE", entity: "AiInstruction", entityId: id, newData: { key: entity.key, restoredDefault: true } })
  })
}

export async function bulkDeleteAiInstructions(ids: string[]) {
  const { organizationId, userId } = await guard()
  const result = await run(async () => {
    const outcome = await aiInstructionService.bulkSoftDelete(ids, organizationId)
    if (outcome.deletedIds.length) {
      await auditService.log({
        action: "BULK_DELETE",
        entity: "AiInstruction",
        entityId: outcome.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: outcome.deletedCount },
      })
    }
    return outcome
  })
  if (!result.success) return result
  const { deletedCount, blocked, systemIds } = result.data
  return {
    success: true as const,
    deletedCount,
    blocked: [
      ...blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
      ...systemIds.map((id) => ({ id, reasons: "instrução do sistema (desative ou restaure o padrão)" })),
    ],
  }
}

/** The fixed text of a feature's prompt as the model would receive it now (live data shown as markers). */
export async function previewAiPrompt(usage: AiInstructionUsageId) {
  const { organizationId } = await guard()
  if (!AI_INSTRUCTION_USAGES.includes(usage)) return { success: false as const, error: "Uso inválido" }
  return { success: true as const, prompt: previewPrompt(await getInstructionSet(organizationId), usage) }
}
