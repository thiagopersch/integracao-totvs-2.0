import { prisma } from "@/lib/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import type { CreateDataSourceCategoryInput, UpdateDataSourceCategoryInput } from "@/schemas/data-source-category.schema";
import type { DataSourceCategory } from "@/generated/prisma/client";

class DataSourceCategoryRepository extends BaseRepository<DataSourceCategory> {
  constructor() {
    super(prisma.dataSourceCategory, ["name", "description"], "data_source_categories", "DataSourceCategory");
  }

  protected defaultOrderBy() {
    return { name: "asc" as const };
  }

  protected listInclude() {
    return { _count: { select: { dataSources: { where: { deletedAt: null } } } } };
  }
}

export const dataSourceCategoryRepository = new DataSourceCategoryRepository();

async function assertUniqueName(name: string, organizationId: string, excludeId?: string) {
  const existing = await prisma.dataSourceCategory.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, organizationId, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (existing) throw new Error("Já existe uma categoria com este nome");
}

export const dataSourceCategoryService = {
  async list(params: Parameters<typeof dataSourceCategoryRepository.findAll>[0], organizationId: string) {
    return dataSourceCategoryRepository.findAll(params, organizationId);
  },

  /** Active categories only — for selects in forms and filters. */
  async listActive(organizationId: string) {
    return prisma.dataSourceCategory.findMany({
      where: { organizationId, deletedAt: null, status: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
  },

  async listAll(organizationId: string) {
    return dataSourceCategoryRepository.listAll(organizationId);
  },

  async getById(id: string, organizationId: string) {
    return dataSourceCategoryRepository.findById(id, organizationId);
  },

  async create(input: CreateDataSourceCategoryInput, organizationId: string) {
    await assertUniqueName(input.name, organizationId);
    return dataSourceCategoryRepository.create({ ...input, organizationId });
  },

  async update(id: string, input: UpdateDataSourceCategoryInput, organizationId: string) {
    if (input.name) await assertUniqueName(input.name, organizationId, id);
    return dataSourceCategoryRepository.update(id, input, organizationId);
  },

  async softDelete(id: string, organizationId: string) {
    return dataSourceCategoryRepository.softDelete(id, organizationId);
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    return dataSourceCategoryRepository.setStatus(id, status, organizationId);
  },

  async restore(id: string, organizationId: string) {
    return dataSourceCategoryRepository.restore(id, organizationId);
  },

  async bulkSoftDelete(ids: string[], organizationId: string) {
    return dataSourceCategoryRepository.bulkSoftDelete(ids, organizationId);
  },

  async bulkRestore(ids: string[], organizationId: string) {
    return dataSourceCategoryRepository.bulkRestore(ids, organizationId);
  },
};
