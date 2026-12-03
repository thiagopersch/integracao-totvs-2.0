import { prisma } from "@/lib/prisma";
import { BaseRepository } from "@/repositories/base.repository";
import type { SortParams } from "@/types/common";
import { safeOrderBy } from "@/lib/sort";
import { rebaseManualUrl } from "@/lib/data-sources/manual";
import type { CreateDataSourceInput, UpdateDataSourceInput } from "@/schemas/data-source.schema";
import type { DataSource } from "@/generated/prisma/client";

class DataSourceRepository extends BaseRepository<DataSource> {
  constructor() {
    super(prisma.dataSource, ["title", "link"], "data_sources", "DataSource");
  }

  protected orderByFor(sort: SortParams) {
    // "categoryName" is the table column id; sort through the relation.
    if (sort.field === "categoryName") return { category: { name: sort.direction === "asc" ? "asc" : "desc" } };
    return safeOrderBy(sort);
  }

  protected defaultOrderBy() {
    return { createdAt: "desc" as const };
  }

  protected listInclude() {
    return { category: { select: { id: true, name: true } } };
  }

  /** Pages are owned by the source (deleted with it), so they never block its delete/deactivation. */
  protected ownedModels() {
    return ["DataSourcePage"];
  }
}

export const dataSourceRepository = new DataSourceRepository();

async function assertUniqueLink(link: string, categoryId: string, organizationId: string, excludeId?: string) {
  const existing = await prisma.dataSource.findFirst({
    where: { link, categoryId, organizationId, deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (existing) throw new Error("Este link já está cadastrado nesta categoria");
}

async function assertCategory(categoryId: string, organizationId: string) {
  const category = await prisma.dataSourceCategory.findFirst({
    where: { id: categoryId, organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!category) throw new Error("Categoria não encontrada");
}

async function rebasePages(dataSourceId: string, oldLink: string, newLink: string) {
  const pages = await prisma.dataSourcePage.findMany({ where: { dataSourceId }, select: { id: true, url: true } });
  for (const page of pages) {
    await prisma.dataSourcePage.update({ where: { id: page.id }, data: { url: rebaseManualUrl(page.url, oldLink, newLink) } });
  }
}

export const dataSourceService = {
  async list(params: Parameters<typeof dataSourceRepository.findAll>[0], organizationId: string) {
    return dataSourceRepository.findAll(params, organizationId);
  },

  async getById(id: string, organizationId: string) {
    return dataSourceRepository.findById(id, organizationId);
  },

  async create(input: CreateDataSourceInput, organizationId: string) {
    await assertCategory(input.categoryId, organizationId);
    await assertUniqueLink(input.link, input.categoryId, organizationId);
    return dataSourceRepository.create({ ...input, organizationId, syncStatus: "PENDING" });
  },

  async update(id: string, input: UpdateDataSourceInput, organizationId: string) {
    const current = await dataSourceRepository.findById(id, organizationId);
    if (!current) throw new Error("Fonte de dados não encontrada");
    if (input.categoryId) await assertCategory(input.categoryId, organizationId);
    const link = input.link ?? current.link;
    const categoryId = input.categoryId ?? current.categoryId;
    if (input.link || input.categoryId) await assertUniqueLink(link, categoryId, organizationId, id);

    const origin = input.origin ?? current.origin;
    const originChanged = origin !== current.origin;
    const linkChanged = link !== current.link;

    if (origin === "MANUAL") {
      // Manual content doesn't depend on the link: keep it, just point the pages at the new address.
      const entity = await dataSourceRepository.update(
        id,
        originChanged ? { ...input, syncStatus: current.pageCount > 0 ? "OK" : "PENDING", syncError: null } : input,
        organizationId,
      );
      if (linkChanged) await rebasePages(id, current.link, link);
      return entity;
    }

    // Back to downloading, a new link or a different crawl scope makes the stored snapshot stale.
    const stale =
      originChanged || linkChanged || (input.includeChildren !== undefined && input.includeChildren !== current.includeChildren);
    return dataSourceRepository.update(id, stale ? { ...input, syncStatus: "PENDING", syncError: null } : input, organizationId);
  },

  async softDelete(id: string, organizationId: string) {
    return dataSourceRepository.softDelete(id, organizationId);
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    return dataSourceRepository.setStatus(id, status, organizationId);
  },

  async restore(id: string, organizationId: string) {
    return dataSourceRepository.restore(id, organizationId);
  },

  async bulkSoftDelete(ids: string[], organizationId: string) {
    return dataSourceRepository.bulkSoftDelete(ids, organizationId);
  },

  async bulkRestore(ids: string[], organizationId: string) {
    return dataSourceRepository.bulkRestore(ids, organizationId);
  },
};
