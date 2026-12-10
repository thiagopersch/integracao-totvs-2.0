import { prisma } from "@/lib/prisma"
import { BaseRepository, type BulkDeleteResult } from "@/repositories/base.repository"
import { AI_INSTRUCTION_BLOCKS, getInstructionBlock } from "@/lib/ai/instruction-registry"
import { canDeactivate, validateInstructionText, type InstructionRow } from "@/lib/ai/instructions"
import type { AiInstructionInput } from "@/schemas/ai-instruction.schema"
import type { AiInstruction } from "@/generated/prisma/client"
import type { ListParams } from "@/types/common"

class AiInstructionRepository extends BaseRepository<AiInstruction> {
  constructor() {
    super(prisma.aiInstruction, ["title", "content"], "ai_instructions", "AiInstruction")
  }

  protected defaultOrderBy() {
    return [{ usage: "asc" as const }, { position: "asc" as const }, { title: "asc" as const }]
  }
}

const repository = new AiInstructionRepository()

const SYSTEM_BLOCK_MESSAGE = "Instruções do sistema não podem ser excluídas: desative ou restaure o texto padrão."

async function mustFind(id: string, organizationId: string) {
  const row = await repository.findById(id, organizationId)
  if (!row) throw new Error("Instrução não encontrada")
  return row
}

function assertText(key: string | null, content: string) {
  const error = validateInstructionText(key, content)
  if (error) throw new Error(error)
}

export const aiInstructionService = {
  /** `origin` filter: "system" (blocks of the registry) or "custom" (added by the organization). */
  list(params: ListParams, organizationId: string) {
    const { origin, ...filters } = params.filters ?? {}
    const extraWhere = origin === "system" ? { key: { not: null } } : origin === "custom" ? { key: null } : undefined
    return repository.findAll({ ...params, filters }, organizationId, extraWhere)
  },

  /** Active instructions per usage — the cards of the AI tab. */
  async countByUsage(organizationId: string): Promise<Record<string, number>> {
    const groups = await prisma.aiInstruction.groupBy({
      by: ["usage"],
      where: { organizationId, deletedAt: null, status: true },
      _count: { _all: true },
    })
    return Object.fromEntries(groups.map((g) => [g.usage, g._count._all]))
  },

  getById(id: string, organizationId: string) {
    return repository.findById(id, organizationId)
  },

  /** Rows the prompts read (all of the organization, no paging). */
  async listForPrompts(organizationId: string): Promise<InstructionRow[]> {
    return prisma.aiInstruction.findMany({
      where: { organizationId, deletedAt: null },
      select: { key: true, title: true, content: true, usage: true, position: true, status: true },
    })
  },

  /** Creates the system blocks that are missing so they can be edited. Idempotent. */
  async ensureDefaults(organizationId: string) {
    await prisma.aiInstruction.createMany({
      data: AI_INSTRUCTION_BLOCKS.map((b) => ({
        organizationId,
        key: b.key,
        title: b.title,
        content: b.content,
        usage: b.usage,
        position: b.position,
      })),
      skipDuplicates: true,
    })
  },

  /** A custom instruction. */
  async create(input: AiInstructionInput, organizationId: string) {
    assertText(null, input.content)
    return repository.create({ ...input, organizationId, key: null })
  },

  /** System blocks keep their title, usage and order: only the text and the switch change. */
  async update(id: string, input: AiInstructionInput, organizationId: string) {
    const current = await mustFind(id, organizationId)
    if (!current.key) {
      assertText(null, input.content)
      return repository.update(id, input, organizationId)
    }
    const block = getInstructionBlock(current.key)
    if (!block) throw new Error("Bloco desconhecido")
    assertText(current.key, input.content)
    if (!input.status && !canDeactivate(block)) throw new Error("Este bloco não pode ser desativado: restaure o texto padrão se quiser desfazer a edição.")
    return repository.update(id, { content: input.content, status: input.status }, organizationId)
  },

  /** Back to the default text of the code (and active). */
  async restoreDefault(id: string, organizationId: string) {
    const current = await mustFind(id, organizationId)
    const block = current.key ? getInstructionBlock(current.key) : undefined
    if (!block) throw new Error("Só instruções do sistema têm texto padrão")
    return repository.update(id, { content: block.content, status: true }, organizationId)
  },

  async softDelete(id: string, organizationId: string) {
    if ((await mustFind(id, organizationId)).key) throw new Error(SYSTEM_BLOCK_MESSAGE)
    return repository.softDelete(id, organizationId)
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    const current = await mustFind(id, organizationId)
    const block = current.key ? getInstructionBlock(current.key) : undefined
    if (!status && block && !canDeactivate(block)) throw new Error("Este bloco não pode ser desativado: restaure o texto padrão se quiser desfazer a edição.")
    return repository.setStatus(id, status, organizationId)
  },

  restore(id: string, organizationId: string) {
    return repository.restore(id, organizationId)
  },

  async bulkSoftDelete(ids: string[], organizationId: string): Promise<BulkDeleteResult & { systemIds: string[] }> {
    const system = await prisma.aiInstruction.findMany({
      where: { id: { in: ids }, organizationId, key: { not: null } },
      select: { id: true },
    })
    const systemIds = system.map((s) => s.id)
    const result = await repository.bulkSoftDelete(
      ids.filter((id) => !systemIds.includes(id)),
      organizationId
    )
    return { ...result, systemIds }
  },
}
