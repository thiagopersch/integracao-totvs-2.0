import { prisma } from "@/lib/prisma";
import { findBlockingReferences, formatBlockingReferences, type BlockingReference } from "@/lib/entity-relations";
import { assertClientAllowed } from "@/lib/client-access";
import { safeOrderBy } from "@/lib/sort";
import type { CreateExpenseInput, UpdateExpenseInput } from "@/schemas/expense.schema";
import type { ListParams } from "@/types/common";
import type { BulkDeleteResult } from "@/repositories/base.repository";

const includeRelations = {
  client: { select: { id: true, name: true, color: true } },
  project: { select: { id: true, name: true } },
} as const;

/** An expense is visible when it is general (no client) or tied to a client the user may access. */
function scopeWhere(organizationId: string, allowedClientIds: string[]) {
  return {
    organizationId,
    deletedAt: null,
    OR: [{ clientId: null }, { clientId: { in: allowedClientIds } }],
  };
}

async function assertLinks(input: { clientId?: string | null; projectId?: string | null }, organizationId: string, allowedClientIds: string[]) {
  if (input.clientId) {
    assertClientAllowed(input.clientId, allowedClientIds);
    const client = await prisma.client.findFirst({ where: { id: input.clientId, organizationId, deletedAt: null }, select: { id: true } });
    if (!client) throw new Error("Cliente não encontrado");
  }
  if (input.projectId) {
    const project = await prisma.project.findFirst({ where: { id: input.projectId, organizationId, deletedAt: null }, select: { id: true } });
    if (!project) throw new Error("Projeto não encontrado");
  }
}

export const expenseService = {
  async list(params: ListParams, organizationId: string, allowedClientIds: string[]) {
    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const filters = params.filters ?? {};
    const where = {
      ...scopeWhere(organizationId, allowedClientIds),
      ...(filters.period ? { period: String(filters.period) } : {}),
      ...(filters.category ? { category: String(filters.category) } : {}),
      ...(filters.client === "none" ? { clientId: null } : filters.client ? { clientId: String(filters.client) } : {}),
      ...(params.search
        ? {
            AND: [
              {
                OR: [
                  { description: { contains: params.search, mode: "insensitive" as const } },
                  { category: { contains: params.search, mode: "insensitive" as const } },
                ],
              },
            ],
          }
        : {}),
    };
    const orderBy = params.sort ? safeOrderBy(params.sort) : { period: "desc" as const };

    const [data, total] = await Promise.all([
      prisma.expense.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize, include: includeRelations }),
      prisma.expense.count({ where }),
    ]);
    return { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
  },

  /** Distinct categories already used — feeds the category suggestions of the form. */
  async listCategories(organizationId: string) {
    const rows = await prisma.expense.findMany({
      where: { organizationId, deletedAt: null },
      distinct: ["category"],
      select: { category: true },
      orderBy: { category: "asc" },
    });
    return rows.map((r) => r.category);
  },

  async create(input: CreateExpenseInput, organizationId: string, allowedClientIds: string[], createdById: string | null) {
    await assertLinks(input, organizationId, allowedClientIds);
    return prisma.expense.create({
      data: { ...input, clientId: input.clientId || null, projectId: input.projectId || null, organizationId, createdById },
      include: includeRelations,
    });
  },

  async update(id: string, input: UpdateExpenseInput, organizationId: string, allowedClientIds: string[]) {
    const existing = await prisma.expense.findFirst({ where: { id, ...scopeWhere(organizationId, allowedClientIds) } });
    if (!existing) throw new Error("Despesa não encontrada");
    await assertLinks(input, organizationId, allowedClientIds);
    return prisma.expense.update({
      where: { id },
      data: {
        ...input,
        ...(input.clientId !== undefined ? { clientId: input.clientId || null } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId || null } : {}),
      },
      include: includeRelations,
    });
  },

  async remove(id: string, organizationId: string, allowedClientIds: string[]) {
    const existing = await prisma.expense.findFirst({ where: { id, ...scopeWhere(organizationId, allowedClientIds) } });
    if (!existing) throw new Error("Despesa não encontrada");
    const reasons = await findBlockingReferences("Expense", id);
    if (reasons.length > 0) {
      throw new Error(`Não é possível excluir: registro em uso em ${formatBlockingReferences(reasons)}.`);
    }
    await prisma.expense.update({ where: { id }, data: { deletedAt: new Date() } });
  },

  async bulkDelete(ids: string[], organizationId: string, allowedClientIds: string[]): Promise<BulkDeleteResult> {
    const owned = await prisma.expense.findMany({
      where: { id: { in: ids }, ...scopeWhere(organizationId, allowedClientIds) },
      select: { id: true },
    });

    const blocked: { id: string; reasons: BlockingReference[] }[] = [];
    const deletableIds: string[] = [];
    for (const expense of owned) {
      const reasons = await findBlockingReferences("Expense", expense.id);
      if (reasons.length > 0) blocked.push({ id: expense.id, reasons });
      else deletableIds.push(expense.id);
    }

    if (deletableIds.length > 0) {
      await prisma.expense.updateMany({ where: { id: { in: deletableIds }, organizationId }, data: { deletedAt: new Date() } });
    }
    return { deletedCount: deletableIds.length, deletedIds: deletableIds, blocked };
  },
};
