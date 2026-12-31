import { activeFirst } from "@/lib/list-order"
import { assertClientAllowed, branchIdScopeWhere, branchScopeWhere } from "@/lib/client-access"
import { prisma } from "@/lib/prisma"
import { resolveChannelBranch } from "@/lib/rubeus-crm/branch-rule"
import { lastFour, maskToken } from "@/lib/rubeus-crm/mask"
import { decryptSecret, encryptUserSecret } from "@/lib/secret-box"
import { safeOrderBy } from "@/lib/sort"
import type { RequestContext } from "@/lib/tenant"
import type { Prisma, RubeusCrmChannelAction } from "@/generated/prisma/client"
import type { CreateRubeusCrmChannelInput, UpdateRubeusCrmChannelInput } from "@/schemas/rubeus-crm-channel.schema"
import type { ListParams } from "@/types/common"

/**
 * Token + origem of a client's Rubeus CRM. The token is encrypted (AES-256-GCM, same box as the TBC
 * passwords) and leaves this file only through `getCredentials` (straight into a CRM request, on the
 * server) and `revealToken` (after the caller re-typed their own password). Lists, forms, audit
 * entries and every response carry the mask `********abcd` instead.
 */

const SORTABLE_FIELDS = new Set(["name", "origem", "isActive", "createdAt", "updatedAt", "branchId"])

const viewSelect = {
  id: true,
  clientId: true,
  branchId: true,
  branch: { select: { name: true, code: true } },
  crmId: true,
  crm: { select: { name: true } },
  name: true,
  origem: true,
  tokenLast4: true,
  isActive: true,
  createdByName: true,
  updatedByName: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RubeusCrmChannelSelect

type Row = Prisma.RubeusCrmChannelGetPayload<{ select: typeof viewSelect }>
export type RubeusCrmChannelView = Omit<Row, "tokenLast4" | "branch" | "crm"> & { tokenMask: string; branchName: string | null; crmName: string | null }

const toView = ({ tokenLast4, branch, crm, ...row }: Row): RubeusCrmChannelView => ({
  ...row,
  tokenMask: maskToken(tokenLast4),
  branchName: branch ? (branch.code ? `${branch.name} (${branch.code})` : branch.name) : null,
  crmName: crm?.name ?? null,
})

type Scope = Pick<RequestContext, "organizationId" | "userId" | "allowedClientIds" | "unrestrictedBranchClientIds" | "allowedBranchIds">

async function userName(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } })
  return user?.name ?? "Usuário"
}

async function log(channelId: string, scope: Scope, name: string, action: RubeusCrmChannelAction, ip?: string) {
  await prisma.rubeusCrmChannelAccess.create({
    data: { organizationId: scope.organizationId, channelId, userId: scope.userId, userName: name, action, ip: ip ?? null },
  })
}

/** Active branches of a client the user may use. `hasBranches` counts all of them (the rule is about the client). */
async function branchChoices(clientId: string, scope: Scope) {
  const where = { clientId, organizationId: scope.organizationId, deletedAt: null, status: true }
  const [total, branches] = await Promise.all([
    prisma.branch.count({ where }),
    prisma.branch.findMany({ where: { ...where, ...branchScopeWhere(scope) }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true, crms: { where: { status: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } } }),
  ])
  return { hasBranches: total > 0, branches }
}

async function pickBranch(clientId: string, branchId: string | null | undefined, scope: Scope) {
  const { hasBranches, branches } = await branchChoices(clientId, scope)
  const result = resolveChannelBranch({ hasBranches, branchId, branchBelongs: !!branchId && branches.some((b) => b.id === branchId) })
  if (!result.ok) throw new Error(result.error)
  return result.branchId
}

/** The CRM of the branch the token is for: required when the branch has more than one. */
async function pickCrm(branchId: string | null, crmId: string | null | undefined) {
  if (!branchId) return null
  const crms = await prisma.branchCrm.findMany({ where: { branchId, status: true }, select: { id: true } })
  if (crmId && !crms.some((c) => c.id === crmId)) throw new Error("CRM inválido para esta filial")
  if (crmId) return crmId
  if (crms.length > 1) throw new Error("Selecione o CRM da filial a que este token/origem pertence")
  return crms[0]?.id ?? null
}

async function findOwn(id: string, scope: Scope) {
  const row = await prisma.rubeusCrmChannel.findFirst({ where: { id, organizationId: scope.organizationId, deletedAt: null, AND: [branchIdScopeWhere(scope)] } })
  if (!row) throw new Error("Canal não encontrado")
  assertClientAllowed(row.clientId, scope.allowedClientIds)
  return row
}

export const rubeusCrmChannelService = {
  async list(clientId: string, params: ListParams, scope: Scope) {
    assertClientAllowed(clientId, scope.allowedClientIds)
    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const status = (params.filters ?? {}).status
    const where: Prisma.RubeusCrmChannelWhereInput = {
      organizationId: scope.organizationId,
      clientId,
      deletedAt: null,
      AND: [branchIdScopeWhere(scope)],
      ...(typeof (params.filters ?? {}).branchId === "string" && params.filters?.branchId ? { branchId: String(params.filters.branchId) } : {}),
      ...(status === "active" ? { isActive: true } : status === "inactive" ? { isActive: false } : {}),
      ...(params.search ? { name: { contains: params.search, mode: "insensitive" } } : {}),
    }
    const orderBy: Prisma.RubeusCrmChannelOrderByWithRelationInput =
      params.sort?.field === "branchId"
        ? { branch: { name: params.sort.direction === "desc" ? "desc" : "asc" } }
        : params.sort && SORTABLE_FIELDS.has(params.sort.field)
          ? safeOrderBy(params.sort)
          : { name: "asc" }
    const [rows, total] = await Promise.all([
      prisma.rubeusCrmChannel.findMany({ where, orderBy: activeFirst("isActive", orderBy, params.sort), skip: (page - 1) * pageSize, take: pageSize, select: viewSelect }),
      prisma.rubeusCrmChannel.count({ where }),
    ])
    return { data: rows.map(toView), meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }
  },

  /** Active channels of the clients the user can see — for the search screens' pickers. No token. */
  async listUsable(scope: Scope) {
    return prisma.rubeusCrmChannel.findMany({
      where: { organizationId: scope.organizationId, clientId: { in: scope.allowedClientIds }, deletedAt: null, isActive: true, AND: [branchIdScopeWhere(scope)] },
      orderBy: [{ client: { name: "asc" } }, { name: "asc" }],
      select: { id: true, clientId: true, branchId: true, crmId: true, name: true, origem: true, branch: { select: { name: true, code: true } }, client: { select: { name: true, color: true, linkCrm: true } } },
    })
  },

  async create(input: CreateRubeusCrmChannelInput, scope: Scope, ip?: string) {
    assertClientAllowed(input.clientId, scope.allowedClientIds)
    const client = await prisma.client.findFirst({ where: { id: input.clientId, organizationId: scope.organizationId }, select: { id: true } })
    if (!client) throw new Error("Cliente não encontrado")
    const clash = await prisma.rubeusCrmChannel.findFirst({
      where: { clientId: input.clientId, origem: input.origem },
      select: { deletedAt: true },
    })
    if (clash) throw new Error(clash.deletedAt ? "Já existiu um canal com esta origem neste cliente (excluído). Use outra origem." : "Este cliente já tem um canal com esta origem")
    const branchId = await pickBranch(input.clientId, input.branchId, scope)
    const crmId = await pickCrm(branchId, input.crmId)
    const name = await userName(scope.userId)
    const row = await prisma.rubeusCrmChannel.create({
      data: {
        organizationId: scope.organizationId,
        clientId: input.clientId,
        branchId,
        crmId,
        name: input.name,
        origem: input.origem,
        token: encryptUserSecret(input.token),
        tokenLast4: lastFour(input.token),
        isActive: input.isActive,
        createdById: scope.userId,
        createdByName: name,
      },
      select: viewSelect,
    })
    await log(row.id, scope, name, "CREATE", ip)
    return toView(row)
  },

  async update(id: string, input: UpdateRubeusCrmChannelInput, scope: Scope, ip?: string) {
    const existing = await findOwn(id, scope)
    if (input.origem !== existing.origem) {
      const clash = await prisma.rubeusCrmChannel.findFirst({ where: { clientId: existing.clientId, origem: input.origem, id: { not: id } }, select: { id: true } })
      if (clash) throw new Error("Este cliente já tem um canal com esta origem")
    }
    const branchId = await pickBranch(existing.clientId, input.branchId, scope)
    const crmId = await pickCrm(branchId, input.crmId)
    const name = await userName(scope.userId)
    const row = await prisma.rubeusCrmChannel.update({
      where: { id },
      data: {
        branchId,
        crmId,
        name: input.name,
        origem: input.origem,
        isActive: input.isActive,
        updatedById: scope.userId,
        updatedByName: name,
        ...(input.token ? { token: encryptUserSecret(input.token), tokenLast4: lastFour(input.token) } : {}),
      },
      select: viewSelect,
    })
    await log(id, scope, name, "UPDATE", ip)
    return { view: toView(row), tokenChanged: !!input.token, originalOrigem: existing.origem }
  },

  /** Active branches of the client for the channel form; empty = the client has none (or none for this user). */
  async listBranchOptions(clientId: string, scope: Scope) {
    assertClientAllowed(clientId, scope.allowedClientIds)
    const { hasBranches, branches } = await branchChoices(clientId, scope)
    return { hasBranches, branches }
  },

  async setActive(id: string, isActive: boolean, scope: Scope, ip?: string) {
    await findOwn(id, scope)
    const name = await userName(scope.userId)
    const row = await prisma.rubeusCrmChannel.update({ where: { id }, data: { isActive, updatedById: scope.userId, updatedByName: name }, select: viewSelect })
    await log(id, scope, name, "UPDATE", ip)
    return toView(row)
  },

  /** Soft delete (the access history stays). A channel with searches in the history is kept for it, just hidden. */
  async remove(id: string, scope: Scope, ip?: string) {
    const existing = await findOwn(id, scope)
    const name = await userName(scope.userId)
    await prisma.rubeusCrmChannel.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, updatedById: scope.userId, updatedByName: name } })
    await log(id, scope, name, "DELETE", ip)
    return { name: existing.name, clientId: existing.clientId, origem: existing.origem }
  },

  /** Token + origem for ONE CRM request, decrypted on the server. Never returned to a client component. */
  async getCredentials(id: string, scope: Scope) {
    const row = await findOwn(id, scope)
    if (!row.isActive) throw new Error("Este canal está inativo")
    return { channelId: row.id, clientId: row.clientId, origem: row.origem, token: decryptSecret(row.token) }
  },

  /** First active channel of a client (when the screen did not pick one). */
  async firstActiveId(clientId: string, scope: Scope) {
    assertClientAllowed(clientId, scope.allowedClientIds)
    const row = await prisma.rubeusCrmChannel.findFirst({
      where: { organizationId: scope.organizationId, clientId, deletedAt: null, isActive: true },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    })
    return row?.id ?? null
  },

  /** The only way the token leaves as text. The caller has already proven who they are. */
  async revealToken(id: string, scope: Scope, ip?: string) {
    const row = await findOwn(id, scope)
    await log(id, scope, await userName(scope.userId), "REVEAL", ip)
    return decryptSecret(row.token)
  },

  async logDeniedReveal(id: string, scope: Scope, ip?: string) {
    const row = await prisma.rubeusCrmChannel.findFirst({ where: { id, organizationId: scope.organizationId }, select: { id: true, clientId: true } })
    if (!row) return
    assertClientAllowed(row.clientId, scope.allowedClientIds)
    await log(id, scope, await userName(scope.userId), "REVEAL_DENIED", ip)
  },

  async listAccesses(id: string, params: ListParams, scope: Scope) {
    await findOwn(id, scope)
    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const where = { organizationId: scope.organizationId, channelId: id }
    const [data, total] = await Promise.all([
      prisma.rubeusCrmChannelAccess.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, userName: true, action: true, ip: true, createdAt: true },
      }),
      prisma.rubeusCrmChannelAccess.count({ where }),
    ])
    return { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } }
  },
}
