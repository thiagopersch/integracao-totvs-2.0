import { prisma } from "@/lib/prisma";
import { activeFirst } from "@/lib/list-order";
import { safeOrderBy } from "@/lib/sort";
import type { BulkDeleteResult } from "@/repositories/base.repository";
import type { BlockingReference } from "@/lib/entity-relations";
import type { ExpenseCategoryInput } from "@/schemas/expense-category.schema";
import type { ListParams } from "@/types/common";

/** Expenses hold the category's name, not its id: "in use" is counted by name. */
const usage = (organizationId: string, name: string, extra: { recurring?: boolean } = {}) =>
  prisma.expense.count({ where: { organizationId, category: name, deletedAt: null, ...extra } });

const inUse = (count: number): BlockingReference[] => [{ model: "Expense", label: "Despesas", field: "category", count }];

async function find(id: string, organizationId: string) {
  const category = await prisma.expenseCategory.findFirst({ where: { id, organizationId, deletedAt: null } });
  if (!category) throw new Error("Categoria não encontrada");
  return category;
}

/** The row using a name, deleted ones included: the database keeps names unique. */
const byName = (organizationId: string, name: string) =>
  prisma.expenseCategory.findFirst({ where: { organizationId, name: { equals: name, mode: "insensitive" } } });

export const expenseCategoryService = {
  async list(params: ListParams, organizationId: string) {
    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const where = {
      organizationId,
      deletedAt: null,
      ...(params.search ? { name: { contains: params.search, mode: "insensitive" as const } } : {}),
    };
    const orderBy = params.sort && ["name", "status"].includes(params.sort.field) ? safeOrderBy(params.sort) : { name: "asc" as const };
    const [rows, total] = await Promise.all([
      prisma.expenseCategory.findMany({ where, orderBy: activeFirst("status", orderBy, params.sort), skip: (page - 1) * pageSize, take: pageSize }),
      prisma.expenseCategory.count({ where }),
    ]);
    const counts = await prisma.expense.groupBy({
      by: ["category"],
      where: { organizationId, deletedAt: null, category: { in: rows.map((r) => r.name) } },
      _count: { _all: true },
    });
    const byCategory = new Map(counts.map((c) => [c.category, c._count._all]));
    const data = rows.map((r) => ({ id: r.id, name: r.name, description: r.description, color: r.color, status: r.status, expenses: byCategory.get(r.name) ?? 0 }));
    return { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
  },

  /** Names offered on the expense form. */
  async activeNames(organizationId: string) {
    const rows = await prisma.expenseCategory.findMany({
      where: { organizationId, deletedAt: null, status: true },
      select: { name: true },
      orderBy: { name: "asc" },
    });
    return rows.map((r) => r.name);
  },

  /**
   * The registered spelling of a name typed on an expense; a new name is registered on the spot, and a
   * deleted one comes back.
   */
  async ensure(organizationId: string, name: string) {
    const existing = await byName(organizationId, name);
    if (existing && !existing.deletedAt) return existing.name;
    if (existing) {
      await prisma.expenseCategory.update({ where: { id: existing.id }, data: { deletedAt: null, status: true } });
      return existing.name;
    }
    await prisma.expenseCategory.createMany({ data: [{ organizationId, name }], skipDuplicates: true });
    return name;
  },

  async create(input: ExpenseCategoryInput, organizationId: string) {
    const existing = await byName(organizationId, input.name);
    if (existing && !existing.deletedAt) throw new Error("Já existe uma categoria com esse nome");
    return existing
      ? prisma.expenseCategory.update({ where: { id: existing.id }, data: { ...input, deletedAt: null } })
      : prisma.expenseCategory.create({ data: { ...input, organizationId } });
  },

  async update(id: string, input: ExpenseCategoryInput, organizationId: string) {
    const current = await find(id, organizationId);
    const other = await byName(organizationId, input.name);
    if (other && other.id !== id) throw new Error("Já existe (ou já existiu) uma categoria com esse nome");
    if (!input.status && current.status) await this.assertCanDeactivate(current.name, organizationId);
    // The expenses follow the new name in the same transaction.
    const [category] = await prisma.$transaction([
      prisma.expenseCategory.update({ where: { id }, data: input }),
      prisma.expense.updateMany({ where: { organizationId, category: current.name }, data: { category: input.name } }),
    ]);
    return category;
  },

  async assertCanDeactivate(name: string, organizationId: string) {
    const recurring = await usage(organizationId, name, { recurring: true });
    if (recurring) throw new Error(`Não é possível desativar: ${recurring} despesa(s) recorrente(s) usam esta categoria.`);
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    const current = await find(id, organizationId);
    if (!status) await this.assertCanDeactivate(current.name, organizationId);
    await prisma.expenseCategory.update({ where: { id }, data: { status } });
  },

  async remove(id: string, organizationId: string) {
    const current = await find(id, organizationId);
    const count = await usage(organizationId, current.name);
    if (count) throw new Error(`Não é possível excluir: registro em uso em ${count} despesa(s).`);
    await prisma.expenseCategory.update({ where: { id }, data: { deletedAt: new Date() } });
  },

  async bulkDelete(ids: string[], organizationId: string): Promise<BulkDeleteResult> {
    const owned = await prisma.expenseCategory.findMany({ where: { id: { in: ids }, organizationId, deletedAt: null } });
    const blocked: BulkDeleteResult["blocked"] = [];
    const deletedIds: string[] = [];
    for (const category of owned) {
      const count = await usage(organizationId, category.name);
      if (count) blocked.push({ id: category.id, reasons: inUse(count) });
      else deletedIds.push(category.id);
    }
    if (deletedIds.length) {
      await prisma.expenseCategory.updateMany({ where: { id: { in: deletedIds }, organizationId }, data: { deletedAt: new Date() } });
    }
    return { deletedCount: deletedIds.length, deletedIds, blocked };
  },
};
