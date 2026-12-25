import { ACTIVATABLE, activeFirst } from "@/lib/list-order";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { findBlockingReferences, findBlockingReferencesMany, formatBlockingReferences, type BlockingReference } from "@/lib/entity-relations";
import type { ListParams, PaginationMeta, SortParams } from "@/types/common";
import { safeOrderBy } from "@/lib/sort";

export interface BulkDeleteBlocked {
  id: string;
  reasons: BlockingReference[];
}

export interface BulkDeleteResult {
  deletedCount: number;
  deletedIds: string[];
  blocked: BulkDeleteBlocked[];
}

function toColumnName(field: string): string {
  return field.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
}

/**
 * Minimal shape of a Prisma model delegate (e.g. `prisma.client`) that
 * BaseRepository relies on. Kept loose on the `where`/`data` payloads
 * (each Prisma model has its own generated WhereInput/CreateInput/etc.)
 * since BaseRepository builds those generically across every entity.
 */
export interface CrudDelegate<T> {
  findMany(args: {
    where: Record<string, unknown>;
    orderBy: Record<string, unknown> | Record<string, unknown>[];
    skip?: number;
    take?: number;
    include?: Record<string, unknown>;
  }): Promise<T[]>;
  count(args: { where: Record<string, unknown> }): Promise<number>;
  findFirst(args: { where: Record<string, unknown> }): Promise<T | null>;
  create(args: { data: Record<string, unknown> }): Promise<T>;
  update(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<T>;
  updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<{ count: number }>;
}

export class BaseRepository<T extends { id: string; deletedAt: Date | null }> {
  constructor(
    protected model: CrudDelegate<T>,
    protected searchFields: string[] = ["name"],
    protected tableName?: string,
    /** Prisma model name (e.g. "Tbc"), used to look up other registries that still reference a row before deleting it. */
    protected modelName?: string
  ) {}

  /**
   * Resolves matching row ids via a raw, accent- and case-insensitive query
   * (Postgres unaccent + pg_trgm, see prisma/migrations/*_add_organization_and_business_domain).
   * Falls back to undefined (caller uses a plain `contains` clause) when no
   * tableName was configured for this repository.
   */
  private async resolveSearchIds(search: string, organizationId?: string): Promise<string[] | undefined> {
    if (!search || !this.tableName) return undefined;

    const columns = this.searchFields.map(toColumnName);
    const conditions = columns
      .map(
        (col) =>
          Prisma.sql`immutable_unaccent(lower(${Prisma.raw(`"${col}"`)})) ILIKE immutable_unaccent(lower(${"%" + search + "%"}))`
      )
      .reduce((acc, cond) => Prisma.sql`${acc} OR ${cond}`);

    const orgClause = organizationId ? Prisma.sql`AND "organization_id" = ${organizationId}` : Prisma.sql``;

    // Only live rows: buildWhere always adds `deletedAt: null`, so deleted matches were ids shipped
    // back to Postgres for nothing (the list already filtered them out).
    const rows = await prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM ${Prisma.raw(`"${this.tableName}"`)} WHERE (${conditions}) ${orgClause} AND "deleted_at" IS NULL`
    );
    return rows.map((r) => r.id);
  }

  async buildWhere(input: ListParams & { status?: boolean }, organizationId?: string): Promise<Record<string, unknown>> {
    const where: Record<string, unknown> = { deletedAt: null };
    if (organizationId) where.organizationId = organizationId;

    if (input.filters) {
      for (const [key, value] of Object.entries(input.filters)) {
        // Equality on primitives only — an object value (e.g. `{ password: { startsWith: "a" } }`)
        // would turn this into an arbitrary Prisma query operator.
        if (value !== undefined && value !== "" && (typeof value === "string" || typeof value === "number" || typeof value === "boolean")) {
          if (value === "true" || value === "false") {
            where[key] = value === "true";
          } else {
            where[key] = value;
          }
        }
      }
    }

    if (input.search) {
      const ids = await this.resolveSearchIds(input.search, organizationId);
      const related = this.relationSearchClauses(input.search);
      if (related.length) {
        // Own columns OR related names (client, branch, requester…). `OR` is a key the services' extraWhere never sets.
        const own = ids
          ? [{ id: { in: ids } }]
          : this.searchFields.map((field) => ({ [field]: { contains: input.search, mode: "insensitive" } }));
        where.OR = [...own, ...related];
      } else if (ids) {
        where.id = { in: ids };
      } else {
        where.OR = this.searchFields.map((field) => ({
          [field]: { contains: input.search, mode: "insensitive" },
        }));
      }
    }

    return where;
  }

  /** Extra `where` clauses (OR-ed with the own columns) so the search box also matches names of related rows. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected relationSearchClauses(_search: string): Record<string, unknown>[] {
    return [];
  }

  /** Maps a validated sort column to a Prisma orderBy. Override to sort by a relation (e.g. `client` → `{ client: { name } }`). */
  protected orderByFor(sort: SortParams): Record<string, unknown> {
    return safeOrderBy(sort);
  }

  /** Child models this entity owns (deleted together with it), so they never block its own delete. */
  protected ownedModels(): string[] {
    return [];
  }

  /** Extra "still in use" checks the generic FK scan can't express (e.g. links whose parent row is soft-deleted). */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected async extraBlockingReferences(_id: string): Promise<BlockingReference[]> {
    return [];
  }

  private async blockingReasons(id: string): Promise<BlockingReference[]> {
    if (!this.modelName) return [];
    const [generic, extra] = await Promise.all([
      findBlockingReferences(this.modelName, id, { ignoreModels: this.ownedModels() }),
      this.extraBlockingReferences(id),
    ]);
    return [...generic, ...extra];
  }

  /** Relations loaded with each row of the paginated list. */
  protected listInclude(): Record<string, unknown> | undefined {
    return undefined;
  }

  /** Order used when the caller hasn't picked a column to sort by. Override for entities with a custom default (e.g. favorites first). */
  protected defaultOrderBy(): Record<string, unknown> | Record<string, unknown>[] {
    return { createdAt: "desc" as const };
  }

  /** The caller's sort (or the default), with switched-off records last. */
  private listOrder(sort?: SortParams) {
    const activatable = this.modelName ? ACTIVATABLE[this.modelName] : undefined;
    const fallback = activatable?.alphabetical ? { [activatable.alphabetical]: "asc" as const } : this.defaultOrderBy();
    const orderBy = sort ? this.orderByFor(sort) : fallback;
    return activatable ? activeFirst(activatable.active, orderBy, sort) : orderBy;
  }

  async findAll(params: ListParams & { status?: boolean }, organizationId?: string, extraWhere?: Record<string, unknown>) {
    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const where = await this.buildWhere(params, organizationId);
    if (extraWhere) Object.assign(where, extraWhere);
    const orderBy = this.listOrder(params.sort);
    const include = this.listInclude();

    const [data, total] = await Promise.all([
      this.model.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        ...(include ? { include } : {}),
      }),
      this.model.count({ where }),
    ]);

    return {
      data: data as T[],
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      } as PaginationMeta,
    };
  }

  async findById(id: string, organizationId?: string, extraWhere?: Record<string, unknown>): Promise<T | null> {
    return this.model.findFirst({
      where: { id, deletedAt: null, ...(organizationId ? { organizationId } : {}), ...extraWhere },
    }) as Promise<T | null>;
  }

  async create(data: Partial<T>): Promise<T> {
    return this.model.create({ data }) as Promise<T>;
  }

  async update(id: string, data: Partial<T>, organizationId?: string, extraWhere?: Record<string, unknown>): Promise<T> {
    return this.model.update({
      where: { id, ...(organizationId ? { organizationId } : {}), ...extraWhere },
      data,
    }) as Promise<T>;
  }

  async softDelete(id: string, organizationId?: string, extraWhere?: Record<string, unknown>): Promise<T> {
    if (this.modelName) {
      const reasons = await this.blockingReasons(id);
      if (reasons.length > 0) {
        throw new Error(`Não é possível excluir: registro em uso em ${formatBlockingReferences(reasons)}.`);
      }
    }
    return this.model.update({
      where: { id, ...(organizationId ? { organizationId } : {}), ...extraWhere },
      data: { deletedAt: new Date() },
    }) as Promise<T>;
  }

  async restore(id: string, organizationId?: string, extraWhere?: Record<string, unknown>): Promise<T> {
    return this.model.update({
      where: { id, ...(organizationId ? { organizationId } : {}), ...extraWhere },
      data: { deletedAt: null },
    }) as Promise<T>;
  }

  /** Flips the `status` (Ativado/Desativado) flag directly from the table row — blocked, like delete, when another registry still references this record. */
  async setStatus(id: string, status: boolean, organizationId?: string, extraWhere?: Record<string, unknown>): Promise<T> {
    if (!status && this.modelName) {
      const reasons = await this.blockingReasons(id);
      if (reasons.length > 0) {
        throw new Error(`Não é possível desativar: registro em uso em ${formatBlockingReferences(reasons)}.`);
      }
    }
    return this.model.update({
      where: { id, ...(organizationId ? { organizationId } : {}), ...extraWhere },
      data: { status },
    }) as Promise<T>;
  }

  async bulkSoftDelete(ids: string[], organizationId?: string, extraWhere?: Record<string, unknown>): Promise<BulkDeleteResult> {
    if (!this.modelName) {
      const result = await this.model.updateMany({
        where: { id: { in: ids }, ...(organizationId ? { organizationId } : {}), ...extraWhere },
        data: { deletedAt: new Date() },
      });
      return { deletedCount: result.count, deletedIds: ids, blocked: [] };
    }

    const blocked: BulkDeleteBlocked[] = [];
    const deletableIds: string[] = [];

    // One GROUP BY per referencing model for the whole batch, plus each repository's extra checks in parallel.
    const [genericById, extras] = await Promise.all([
      findBlockingReferencesMany(this.modelName, ids, { ignoreModels: this.ownedModels() }),
      Promise.all(ids.map((id) => this.extraBlockingReferences(id))),
    ]);
    ids.forEach((id, i) => {
      const reasons = [...(genericById.get(id) ?? []), ...extras[i]];
      if (reasons.length > 0) blocked.push({ id, reasons });
      else deletableIds.push(id);
    });

    if (deletableIds.length > 0) {
      await this.model.updateMany({
        where: { id: { in: deletableIds }, ...(organizationId ? { organizationId } : {}), ...extraWhere },
        data: { deletedAt: new Date() },
      });
    }

    return { deletedCount: deletableIds.length, deletedIds: deletableIds, blocked };
  }

  async bulkRestore(ids: string[], organizationId?: string, extraWhere?: Record<string, unknown>): Promise<number> {
    const result = await this.model.updateMany({
      where: { id: { in: ids }, ...(organizationId ? { organizationId } : {}), ...extraWhere },
      data: { deletedAt: null },
    });
    return result.count;
  }

  async listAll(organizationId?: string): Promise<T[]> {
    return this.model.findMany({
      where: { deletedAt: null, ...(organizationId ? { organizationId } : {}) },
      orderBy:
        this.modelName && ACTIVATABLE[this.modelName]
          ? activeFirst(ACTIVATABLE[this.modelName].active, { name: "asc" })
          : { name: "asc" as const },
    }) as Promise<T[]>;
  }
}
