import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { documentPath } from "@/lib/data-sources/document";
import { BaseRepository } from "@/repositories/base.repository";
import type { SortParams } from "@/types/common";
import { safeOrderBy } from "@/lib/sort";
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
    return ["DataSourcePage", "DataSourceDocument", "DataSourceImage"];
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

export const dataSourceService = {
  async list(params: Parameters<typeof dataSourceRepository.findAll>[0], organizationId: string) {
    return dataSourceRepository.findAll(params, organizationId);
  },

  async getById(id: string, organizationId: string) {
    return dataSourceRepository.findById(id, organizationId);
  },

  async create(input: CreateDataSourceInput, organizationId: string) {
    await assertCategory(input.categoryId, organizationId);
    if (input.origin === "DOCUMENT") {
      // The "link" of a document is its own page, so the assistant's references stay clickable.
      const id = randomUUID();
      return dataSourceRepository.create({
        ...input,
        id,
        link: documentPath(id),
        includeChildren: false,
        organizationId,
        syncStatus: "PENDING",
      });
    }
    await assertUniqueLink(input.link!, input.categoryId, organizationId);
    return dataSourceRepository.create({ ...input, organizationId, syncStatus: "PENDING" });
  },

  async update(id: string, data: UpdateDataSourceInput, organizationId: string) {
    // The type of a source never changes after creation.
    const input = { ...data };
    delete input.origin;
    const current = await dataSourceRepository.findById(id, organizationId);
    if (!current) throw new Error("Fonte de dados não encontrada");
    if (input.categoryId) await assertCategory(input.categoryId, organizationId);
    if (current.origin === "DOCUMENT") {
      const fields = { ...input };
      delete fields.link;
      delete fields.includeChildren;
      const entity = await dataSourceRepository.update(id, fields, organizationId);
      if (fields.title && fields.title !== current.title) {
        await prisma.dataSourcePage.updateMany({ where: { dataSourceId: id }, data: { title: fields.title } });
      }
      return entity;
    }
    const link = input.link ?? current.link;
    const categoryId = input.categoryId ?? current.categoryId;
    if (input.link || input.categoryId) await assertUniqueLink(link, categoryId, organizationId, id);

    if (link !== current.link) {
      // The stored text belongs to the old address.
      const entity = await dataSourceRepository.update(
        id,
        { ...input, origin: "LINK", syncStatus: "PENDING", syncError: null, pageCount: 0 },
        organizationId,
      );
      await prisma.dataSourcePage.deleteMany({ where: { dataSourceId: id } });
      return entity;
    }

    // A different crawl scope makes a downloaded snapshot stale; old hand-provided content has no scope.
    const stale =
      current.origin === "LINK" && input.includeChildren !== undefined && input.includeChildren !== current.includeChildren;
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
