import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptUserSecret } from "@/lib/secret-box";
import { safeOrderBy } from "@/lib/sort";
import type { CreateRubeusCredentialInput, UpdateRubeusCredentialInput } from "@/schemas/rubeus-credential.schema";
import type { Prisma } from "@/generated/prisma/client";
import type { ListParams } from "@/types/common";

/**
 * Rubeus accounts saved by the team (AES-256-GCM, same box as the TBC passwords). The password is
 * only ever read by `getForLogin`, which hands it to the login request and nothing else: lists,
 * audit snapshots and every response carry `hasPassword` instead.
 */

const SORTABLE_FIELDS = new Set(["name", "email", "isActive", "lastCheckedAt", "createdAt"]);

/** Columns safe to show — the password is not among them. */
const viewSelect = {
  id: true,
  name: true,
  email: true,
  isActive: true,
  lastCheckedAt: true,
  lastError: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RubeusCredentialSelect;

export type RubeusCredentialView = Prisma.RubeusCredentialGetPayload<{ select: typeof viewSelect }> & { hasPassword: true };

const withFlag = (row: Prisma.RubeusCredentialGetPayload<{ select: typeof viewSelect }>): RubeusCredentialView => ({ ...row, hasPassword: true });

async function assertEmailFree(organizationId: string, email: string, exceptId?: string) {
  const clash = await prisma.rubeusCredential.findFirst({
    where: { organizationId, deletedAt: null, email: { equals: email, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new Error("Já existe uma conta Rubeus salva com este e-mail");
}

export const rubeusCredentialService = {
  async list(params: ListParams, organizationId: string) {
    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const status = (params.filters ?? {}).status;
    const where: Prisma.RubeusCredentialWhereInput = {
      organizationId,
      deletedAt: null,
      ...(status === "active" ? { isActive: true } : status === "inactive" ? { isActive: false } : {}),
      ...(params.search
        ? { OR: [{ name: { contains: params.search, mode: "insensitive" } }, { email: { contains: params.search, mode: "insensitive" } }] }
        : {}),
    };
    const orderBy = params.sort && SORTABLE_FIELDS.has(params.sort.field) ? safeOrderBy(params.sort) : { name: "asc" as const };
    const [rows, total] = await Promise.all([
      prisma.rubeusCredential.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize, select: viewSelect }),
      prisma.rubeusCredential.count({ where }),
    ]);
    return { data: rows.map(withFlag), meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
  },

  /** Active accounts for the "Usar conta salva" picker: name and e-mail only. */
  async listUsable(organizationId: string) {
    return prisma.rubeusCredential.findMany({
      where: { organizationId, deletedAt: null, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    });
  },

  async getRow(id: string, organizationId: string) {
    const row = await prisma.rubeusCredential.findFirst({ where: { id, organizationId, deletedAt: null }, select: viewSelect });
    if (!row) throw new Error("Conta Rubeus não encontrada");
    return withFlag(row);
  },

  async create(input: CreateRubeusCredentialInput, organizationId: string) {
    await assertEmailFree(organizationId, input.email);
    const row = await prisma.rubeusCredential.create({
      data: { organizationId, name: input.name, email: input.email, password: encryptUserSecret(input.password), isActive: input.isActive },
      select: viewSelect,
    });
    return withFlag(row);
  },

  async update(id: string, input: UpdateRubeusCredentialInput, organizationId: string) {
    const existing = await this.getRow(id, organizationId);
    await assertEmailFree(organizationId, input.email, id);
    const emailChanged = existing.email.toLowerCase() !== input.email.toLowerCase();
    if (emailChanged && !input.password) throw new Error("Ao trocar o e-mail, informe também a senha da nova conta");
    const row = await prisma.rubeusCredential.update({
      where: { id },
      data: {
        name: input.name,
        email: input.email,
        isActive: input.isActive,
        ...(input.password ? { password: encryptUserSecret(input.password) } : {}),
        // A different login: the last check says nothing about it.
        ...(emailChanged || input.password ? { lastCheckedAt: null, lastError: null } : {}),
      },
      select: viewSelect,
    });
    return withFlag(row);
  },

  async setActive(id: string, isActive: boolean, organizationId: string) {
    await this.getRow(id, organizationId);
    const row = await prisma.rubeusCredential.update({ where: { id }, data: { isActive }, select: viewSelect });
    return withFlag(row);
  },

  async remove(id: string, organizationId: string) {
    const existing = await this.getRow(id, organizationId);
    await prisma.rubeusCredential.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    return existing;
  },

  /** The only place the password leaves the database: straight into a Rubeus login request. */
  async getForLogin(id: string, organizationId: string): Promise<{ email: string; password: string }> {
    const row = await prisma.rubeusCredential.findFirst({
      where: { id, organizationId, deletedAt: null, isActive: true },
      select: { email: true, password: true },
    });
    if (!row) throw new Error("Conta Rubeus não encontrada ou inativa");
    return { email: row.email, password: decryptSecret(row.password) };
  },

  /** Outcome of the last login with the account (null error = worked). The message never holds a credential. */
  async recordCheck(id: string, organizationId: string, error: string | null) {
    await prisma.rubeusCredential.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: { lastCheckedAt: new Date(), lastError: error ? error.slice(0, 300) : null },
    });
  },
};
