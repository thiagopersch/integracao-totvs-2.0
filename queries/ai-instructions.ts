// Cached reads. Not a "use server" module: both take organizationId as a trusted argument.
import { cacheLife, cacheTag } from "next/cache"
import { aiInstructionService } from "@/services/ai-instruction.service"
import { buildInstructionSet, type InstructionRow, type InstructionSet } from "@/lib/ai/instructions"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"
import type { ListParams } from "@/types/common"

export async function listAiInstructions(params: ListParams, organizationId: string) {
  "use cache"
  cacheTag("aiInstructions")
  return aiInstructionService.list(params, organizationId)
}

export async function countAiInstructionsByUsage(organizationId: string) {
  "use cache"
  cacheTag("aiInstructions")
  return aiInstructionService.countByUsage(organizationId)
}

async function getInstructionRows(organizationId: string): Promise<InstructionRow[]> {
  "use cache"
  cacheTag("aiInstructions")
  cacheLife("hours")
  return aiInstructionService.listForPrompts(organizationId)
}

/**
 * The instructions the AI prompts use. Never throws: while the migration is pending (or the read
 * fails) the assistant keeps working with the default text of the code.
 */
export async function getInstructionSet(organizationId: string): Promise<InstructionSet> {
  try {
    return buildInstructionSet(await getInstructionRows(organizationId))
  } catch (error) {
    if (isMissingTableError(error)) logMigrationPending("Instruções da IA", error)
    else console.error("[ai-instructions] read failed, using the defaults:", (error as Error).message)
    return buildInstructionSet([])
  }
}
