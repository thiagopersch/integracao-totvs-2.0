import { activeFirst } from "@/lib/list-order"
import { prisma } from "@/lib/prisma"
import { decryptSecret, encryptUserSecret } from "@/lib/secret-box"
import { safeOrderBy } from "@/lib/sort"
import { grantedRecordIds, isAdminScope, listRecordUsers, visibleWhere } from "@/lib/record-access"
import type { CreateRubeusCredentialInput, UpdateRubeusCredentialInput } from "@/schemas/rubeus-credential.schema"
import type { Prisma } from "@/generated/prisma/client"
import type { ListParams } from "@/types/common"

/**
 * Rubeus accounts saved by the team (AES-256-GCM, same box as the TBC passwords). The password is
 * only ever read by `getForLogin`, which hands it to the login request and nothing else: lists,
 * audit snapshots and every response carry `hasPassword` instead.
 */

const SORTABLE_FIELDS = new Set(["name", "email", "isActive", "lastCheckedAt", "createdAt"])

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
} satisfies Prisma.RubeusCredentialSelect

export type RubeusCredentialView = Prisma.RubeusCredentialGetPayload<{ select: typeof viewSelect }> & {
  hasPassword: true
}

const withFlag = (row: Prisma.RubeusCredentialGetPayload<{ select: typeof viewSelect }>): RubeusCredentialView => ({
  ...row,
  hasPassword: true,
})

/**
 * Who is asking. Admins see and manage every account of the organization; everyone else only the
 * ones they saved or were released (lib/record-access.ts). The password is never lent: signing in
 * with an account is allowed to its owner and to users it was released to, not to an admin who
 * merely sees it in the list.
 */
export type RubeusScope = { organizationId: string; userId: string; role: string }

/** Rows the caller may see. */
const visibleTo = async (scope: RubeusScope): Promise<Prisma.RubeusCredentialWhereInput> => ({
  organizationId: scope.organizationId,
  deletedAt: null,
  ...(await visibleWhere<Prisma.RubeusCredentialWhereInput>(scope, "RUBEUS_CREDENTIAL")),
})

/** Accounts the user may sign in with: their own plus the ones released to them (admins included, no exception). */
async function usableBy(userId: string): Promise<Prisma.RubeusCredentialWhereInput> {
  const ids = await grantedRecordIds(userId, "RUBEUS_CREDENTIAL")
  return { AND: [{ OR: ids.length ? [{ userId }, { id: { in: ids } }] : [{ userId }] }] }
}

/** The same e-mail may exist for two users, never twice for the same one. */
async function assertEmailFree(scope: RubeusScope, email: string, exceptId?: string) {
  const clash = await prisma.rubeusCredential.findFirst({
    where: {
      organizationId: scope.organizationId,
      userId: scope.userId,
      deletedAt: null,
      email: { equals: email, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  })
  if (clash) throw new Error("Você já tem uma conta Rubeus salva com este e-mail")
}

export const rubeusCredentialService = {
  async list(params: ListParams, scope: RubeusScope) {
    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const status = (params.filters ?? {}).status
    const where: Prisma.RubeusCredentialWhereInput = {
      ...(await visibleTo(scope)),
      ...(status === "active" ? { isActive: true } : status === "inactive" ? { isActive: false } : {}),
      ...(params.search
        ? {
            OR: [
              { name: { contains: params.search, mode: "insensitive" } },
              { email: { contains: params.search, mode: "insensitive" } },
            ],
          }
        : {}),
    }
    const orderBy =
      params.sort && SORTABLE_FIELDS.has(params.sort.field) ? safeOrderBy(params.sort) : { name: "asc" as const }
    const [rows, total] = await Promise.all([
      prisma.rubeusCredential.findMany({
        where,
        orderBy: activeFirst("isActive", orderBy, params.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { ...viewSelect, userId: true },
      }),
      prisma.rubeusCredential.count({ where }),
    ])
    // Admins see every account, so they also get who each one belongs to (owner + users it was released to).
    const users = isAdminScope(scope)
      ? await listRecordUsers(scope.organizationId, "RUBEUS_CREDENTIAL", rows.map((row) => ({ id: row.id, ownerId: row.userId })))
      : new Map()
    return {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the owner id is dropped from the response
      data: rows.map(({ userId: _owner, ...row }) => ({ ...withFlag(row), users: users.get(row.id) ?? [] })),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    }
  },

  /** Active accounts for the "Usar conta salva" picker: name and e-mail only. The caller's own plus the
   *  ones released to them (admins included) — the picker is for signing in. */
  async listUsable(scope: RubeusScope) {
    return prisma.rubeusCredential.findMany({
      where: { organizationId: scope.organizationId, ...(await usableBy(scope.userId)), deletedAt: null, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    })
  },

  async getRow(id: string, scope: RubeusScope) {
    const row = await prisma.rubeusCredential.findFirst({ where: { id, ...(await visibleTo(scope)) }, select: viewSelect })
    if (!row) throw new Error("Conta Rubeus não encontrada")
    return withFlag(row)
  },

  /** The account is linked to whoever saves it. */
  async create(input: CreateRubeusCredentialInput, scope: RubeusScope) {
    await assertEmailFree(scope, input.email)
    const row = await prisma.rubeusCredential.create({
      data: {
        organizationId: scope.organizationId,
        userId: scope.userId,
        name: input.name,
        email: input.email,
        password: encryptUserSecret(input.password),
        isActive: input.isActive,
      },
      select: viewSelect,
    })
    return withFlag(row)
  },

  async update(id: string, input: UpdateRubeusCredentialInput, scope: RubeusScope) {
    const existing = await this.getRow(id, scope)
    // Uniqueness is per owner: an admin editing someone else's account checks against that owner.
    const owner = await prisma.rubeusCredential.findUnique({ where: { id }, select: { userId: true } })
    await assertEmailFree({ ...scope, userId: owner?.userId ?? scope.userId }, input.email, id)
    const emailChanged = existing.email.toLowerCase() !== input.email.toLowerCase()
    if (emailChanged && !input.password) throw new Error("Ao trocar o e-mail, informe também a senha da nova conta")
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
    })
    return withFlag(row)
  },

  async setActive(id: string, isActive: boolean, scope: RubeusScope) {
    await this.getRow(id, scope)
    const row = await prisma.rubeusCredential.update({ where: { id }, data: { isActive }, select: viewSelect })
    return withFlag(row)
  },

  async remove(id: string, scope: RubeusScope) {
    const existing = await this.getRow(id, scope)
    await prisma.rubeusCredential.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } })
    return existing
  },

  /**
   * The only place the password leaves the database: straight into a Rubeus login request.
   * `ownerUserId` is what user-driven calls pass (only the owner, or a user it was released to, may sign in with the account). The
   * scheduled routine passes none: it signs in unattended with the account its owner chose when
   * saving the routine settings (checked there with `assertUsableBy`).
   */
  async getForLogin(
    id: string,
    organizationId: string,
    ownerUserId?: string
  ): Promise<{ email: string; password: string }> {
    const row = await prisma.rubeusCredential.findFirst({
      where: { id, organizationId, deletedAt: null, isActive: true, ...(ownerUserId ? await usableBy(ownerUserId) : {}) },
      select: { email: true, password: true },
    })
    if (!row) throw new Error("Conta Rubeus não encontrada ou inativa")
    return { email: row.email, password: decryptSecret(row.password) }
  },

  /** Throws unless the account is active and the user may sign in with it — for choosing it in the routine. */
  async assertUsableBy(id: string, scope: RubeusScope) {
    const row = await prisma.rubeusCredential.findFirst({
      where: { id, organizationId: scope.organizationId, ...(await usableBy(scope.userId)), deletedAt: null, isActive: true },
      select: { id: true },
    })
    if (!row) throw new Error("Conta Rubeus não encontrada ou inativa")
  },

  /** Outcome of the last login with the account (null error = worked). The message never holds a credential. */
  async recordCheck(id: string, organizationId: string, error: string | null, ownerUserId?: string) {
    await prisma.rubeusCredential.updateMany({
      where: { id, organizationId, deletedAt: null, ...(ownerUserId ? await usableBy(ownerUserId) : {}) },
      data: { lastCheckedAt: new Date(), lastError: error ? error.slice(0, 300) : null },
    })
  },
}
