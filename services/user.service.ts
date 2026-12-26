import { isPlatformAdminEmail } from "@/lib/platform-admin-email"
import { prisma } from "@/lib/prisma"
import { hashPassword } from "@/lib/encryption"
import { BaseRepository } from "@/repositories/base.repository"
import type { CreateUserInput, UpdateUserInput } from "@/schemas/user.schema"
import type { User, UserRoleLevel } from "@/generated/prisma/client"
import { SYSTEM_ROLE_NAMES } from "@/config/permissions"
import { googleCalendarService } from "@/services/google-calendar.service"

class UserRepository extends BaseRepository<User> {
  constructor() {
    super(prisma.user, ["name", "email"], "users", "User")
  }

  /** A list is of the organization's members, and profile and status are those of the membership. */
  override async buildWhere(input: Parameters<BaseRepository<User>["buildWhere"]>[0], organizationId?: string) {
    const { role, status, ...filters } = input.filters ?? {}
    const where = await super.buildWhere({ ...input, filters })
    if (organizationId) {
      where.memberships = {
        some: {
          organizationId,
          ...(role ? { role } : {}),
          ...(status !== undefined && status !== "" ? { status: String(status) === "true" } : {}),
        },
      }
    }
    return where
  }

  /** The user's own settings and history. They never block deleting/deactivating the account —
   *  only live responsibilities do (analyst link, project manager/member, task or risk owner). */
  protected override ownedModels() {
    return [
      "UserOrganization",
      "UserBranch",
      "UserRole",
      "UserClient",
      "Notification",
      "NotificationSetting",
      "SoapFavorite",
      "SoapTemplate",
      "AuditLog",
      "SoapLog",
      "EmailLog",
      "ApiLog",
      "Filter",
      "Backup",
      "BackupRun",
      "FichaAutomationRun",
      "BackgroundJob",
      "Attachment",
      "Comment",
      "ProjectTaskComment",
      "ProjectTimeEntry",
      "GoogleCalendarConnection",
      "CalendarEventLink",
      "PasswordResetToken",
      "PasswordHistory",
      "UserPreference",
    ]
  }
}

export const userRepository = new UserRepository()

const NOT_FOUND = "Usuário não encontrado"
const RESERVED = "Este e-mail é reservado ao administrador geral do sistema"
const SHARED = "Essa conta é usada em mais de uma organização"

/** Every organization of the account, checked to include the one asking. */
async function membershipsOf(userId: string, organizationId: string) {
  const rows = await prisma.userOrganization.findMany({ where: { userId }, select: { organizationId: true, role: true } })
  if (!rows.some((row) => row.organizationId === organizationId)) throw new Error(NOT_FOUND)
  return rows
}

/** Profile and status as they are in this organization. */
async function asMembers<T extends { id: string; role: UserRoleLevel; status: boolean }>(users: T[], organizationId: string) {
  if (!users.length) return []
  const rows = await prisma.userOrganization.findMany({
    where: { userId: { in: users.map((u) => u.id) } },
    select: { userId: true, organizationId: true, role: true, status: true },
  })
  return users.map((user) => {
    const own = rows.filter((row) => row.userId === user.id)
    const here = own.find((row) => row.organizationId === organizationId)
    return {
      ...user,
      role: here?.role ?? user.role,
      status: user.status && (here?.status ?? true),
      sharedAccount: own.length > 1,
    }
  })
}

/** Takes the account out of one organization; the account and its other organizations stay. */
async function removeMembership(userId: string, organizationId: string) {
  const [user, memberships] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { organizationId: true } }),
    membershipsOf(userId, organizationId),
  ])
  const next = memberships.find((m) => m.organizationId !== organizationId)
  if (!next) throw new Error(NOT_FOUND)
  await prisma.$transaction([
    prisma.userRole.deleteMany({ where: { userId, role: { organizationId } } }),
    prisma.userClient.deleteMany({ where: { userId, client: { organizationId } } }),
    prisma.userBranch.deleteMany({ where: { userId, branch: { organizationId } } }),
    prisma.recordAccess.deleteMany({ where: { userId, organizationId } }),
    prisma.userCalendar.deleteMany({ where: { userId, organizationId } }),
    prisma.analyst.updateMany({ where: { userId, organizationId }, data: { userId: null } }),
    prisma.userOrganization.delete({ where: { userId_organizationId: { userId, organizationId } } }),
    prisma.user.update({
      where: { id: userId },
      data: {
        ...(user.organizationId === organizationId ? { organizationId: next.organizationId, role: next.role } : {}),
        updatedAt: new Date(),
      },
    }),
  ])
}

/** The bcrypt hash never leaves this service — these results reach client components and action responses. */
export type SafeUser = Omit<User, "password">
function omitPassword(user: User): SafeUser
function omitPassword(user: User | null): SafeUser | null
function omitPassword(user: User | null): SafeUser | null {
  if (!user) return null
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, ...rest } = user
  return rest
}

async function findSystemRoleId(level: UserRoleLevel, organizationId: string) {
  const name = SYSTEM_ROLE_NAMES[level]
  const role = await prisma.role.findFirst({ where: { organizationId, isSystem: true, name, deletedAt: null }, select: { id: true } })
  // Saving without the link would create an account that signs in and can open nothing.
  if (!role)
    throw new Error(`Papel do sistema "${name}" não encontrado nesta organização. O usuário ficaria sem acesso.`)
  return role.id
}

/** Case-insensitive: older accounts may still be in mixed case. Raw SQL because Prisma's
 *  insensitive `equals` is an ILIKE, where the `_` of an address is a wildcard. */
async function isEmailTaken(email: string, ignoreUserId = "") {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "users" WHERE lower("email") = lower(${email}) AND "id" <> ${ignoreUserId} LIMIT 1`
  return rows.length > 0
}

/** Ids that really belong to the organization — anything else sent by the client is dropped. */
async function findOrganizationClientIds(clientIds: string[], organizationId: string) {
  const clients = await prisma.client.findMany({
    where: { id: { in: clientIds }, organizationId },
    select: { id: true },
  })
  return clients.map((c) => c.id)
}

/** Custom (non-system) roles of the organization — anything else sent by the client is dropped.
 *  System roles are tied to the user's profile and are never assigned this way. */
async function findCustomRoleIds(roleIds: string[], organizationId: string) {
  const roles = await prisma.role.findMany({
    where: { id: { in: roleIds }, organizationId, isSystem: false, deletedAt: null },
    select: { id: true },
  })
  return roles.map((r) => r.id)
}

/** Branches that really belong to the organization AND to one of the given clients (the clients being
 *  released to the user) — anything else sent by the client is dropped. */
async function findClientBranchIds(branchIds: string[], clientIds: string[], organizationId: string) {
  if (branchIds.length === 0 || clientIds.length === 0) return []
  const branches = await prisma.branch.findMany({
    where: { id: { in: branchIds }, organizationId, clientId: { in: clientIds }, deletedAt: null },
    select: { id: true },
  })
  return branches.map((b) => b.id)
}

/** Operations that replace a user's branch restrictions, to run inside a transaction. */
function replaceBranchAccess(userId: string, branchIds: string[], organizationId: string) {
  return [
    prisma.userBranch.deleteMany({ where: { userId, branch: { organizationId } } }),
    prisma.userBranch.createMany({ data: branchIds.map((branchId) => ({ userId, branchId })) }),
  ] as const
}

/** Operations that replace a user's client access, to run inside a transaction. */
function replaceClientAccess(userId: string, clientIds: string[], organizationId: string) {
  return [
    prisma.userClient.deleteMany({ where: { userId, client: { organizationId } } }),
    prisma.userClient.createMany({ data: clientIds.map((clientId) => ({ userId, clientId })) }),
  ] as const
}

export const userService = {
  async list(params: Parameters<typeof userRepository.findAll>[0], organizationId: string) {
    const result = await userRepository.findAll(params, organizationId)
    return { ...result, data: await asMembers(result.data.map((u) => omitPassword(u)), organizationId) }
  },

  /** Groups the assigned clients per user, for annotating a list of users with their access scope. */
  async getAllowedClientsForUsers(userIds: string[], organizationId: string) {
    if (userIds.length === 0) return {} as Record<string, { id: string; name: string }[]>
    const rows = await prisma.userClient.findMany({
      where: { userId: { in: userIds }, client: { organizationId } },
      include: { client: { select: { id: true, name: true } } },
    })
    const map: Record<string, { id: string; name: string }[]> = {}
    for (const row of rows) {
      ;(map[row.userId] ??= []).push(row.client)
    }
    return map
  },

  /** Groups the branch restrictions per user, for the user form (a client with none = every branch). */
  async getAllowedBranchesForUsers(userIds: string[], organizationId: string) {
    const map: Record<string, { id: string; name: string; clientId: string }[]> = {}
    if (userIds.length === 0) return map
    const rows = await prisma.userBranch.findMany({
      where: { userId: { in: userIds }, branch: { deletedAt: null, organizationId } },
      select: { userId: true, branch: { select: { id: true, name: true, clientId: true } } },
    })
    for (const row of rows) (map[row.userId] ??= []).push(row.branch)
    return map
  },

  /** Every active branch of the organization, to offer in the user form (grouped by client there). */
  listBranchesForAssignment(organizationId: string) {
    return prisma.branch.findMany({
      where: { organizationId, deletedAt: null, client: { deletedAt: null } },
      select: { id: true, name: true, clientId: true },
      orderBy: [{ name: "asc" }],
    })
  },

  /** Ids of the branches a user is currently restricted to (for the self-widening guard). */
  async getAllowedBranchIds(userId: string) {
    const rows = await prisma.userBranch.findMany({ where: { userId }, select: { branchId: true } })
    return rows.map((r) => r.branchId)
  },

  /** Custom roles held by each user, to annotate a list of users (the profile's system role is `User.role`). */
  async getExtraRolesForUsers(userIds: string[], organizationId: string) {
    const map: Record<string, { id: string; name: string }[]> = {}
    if (userIds.length === 0) return map
    const rows = await prisma.userRole.findMany({
      where: { userId: { in: userIds }, role: { isSystem: false, organizationId } },
      select: { userId: true, role: { select: { id: true, name: true } } },
    })
    for (const row of rows) (map[row.userId] ??= []).push(row.role)
    return map
  },

  async getAllowedClientIds(userId: string) {
    const rows = await prisma.userClient.findMany({ where: { userId }, select: { clientId: true } })
    return rows.map((r) => r.clientId)
  },

  async setAllowedClients(userId: string, clientIds: string[], organizationId: string) {
    // The target user must belong to the caller's organization — otherwise this would wipe/replace
    // another tenant's user's client access.
    await membershipsOf(userId, organizationId)
    const validIds = await findOrganizationClientIds(clientIds, organizationId)

    await prisma.$transaction([
      ...replaceClientAccess(userId, validIds, organizationId),
      // Bumps the access stamp: the user's open sessions reload on their next request.
      prisma.user.update({ where: { id: userId }, data: { updatedAt: new Date() } }),
    ])
    return validIds
  },

  async getById(id: string, organizationId: string) {
    const user = omitPassword(await userRepository.findById(id, undefined, { memberships: { some: { organizationId } } }))
    return user ? (await asMembers([user], organizationId))[0] : null
  },

  async create(input: CreateUserInput, organizationId: string) {
    if (isPlatformAdminEmail(input.email)) throw new Error(RESERVED)
    if (await isEmailTaken(input.email)) {
      throw new Error("E-mail já cadastrado. Para a pessoa acessar também esta organização, peça ao administrador geral para vinculá-la em Organizações.")
    }
    const { clientIds = [], branchIds = [], extraRoleIds = [], ...fields } = input
    const [roleId, validClientIds, hashedPassword, validExtraRoleIds] = await Promise.all([
      findSystemRoleId(fields.role, organizationId),
      findOrganizationClientIds(clientIds, organizationId),
      hashPassword(fields.password, organizationId),
      findCustomRoleIds(extraRoleIds, organizationId),
    ])
    const validBranchIds = await findClientBranchIds(branchIds, validClientIds, organizationId)
    return omitPassword(
      await prisma.user.create({
        data: {
          ...fields,
          organizationId,
          password: hashedPassword,
          userRoles: { create: [roleId, ...validExtraRoleIds].map((id) => ({ roleId: id })) },
          allowedClients: { create: validClientIds.map((clientId) => ({ clientId })) },
          allowedBranches: { create: validBranchIds.map((branchId) => ({ branchId })) },
        },
      })
    )
  },

  async update(id: string, input: UpdateUserInput, organizationId: string) {
    const memberships = await membershipsOf(id, organizationId)
    const shared = memberships.length > 1
    const current = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: { email: true, name: true, organizationId: true, changePassword: true },
    })
    const emailChanged = !!input.email && current.email !== input.email
    if (emailChanged) {
      if (isPlatformAdminEmail(input.email!)) throw new Error(RESERVED)
      if (await isEmailTaken(input.email!, id)) throw new Error("E-mail já cadastrado")
    }
    const { clientIds, branchIds, extraRoleIds, ...fields } = input
    // Name, e-mail and password belong to the account: no single organization rewrites them for the others.
    if (
      shared &&
      (emailChanged ||
        (fields.name !== undefined && fields.name !== current.name) ||
        (fields.changePassword !== undefined && fields.changePassword !== current.changePassword))
    ) {
      throw new Error(`${SHARED}: nome, e-mail e senha são alterados só pela própria pessoa. Perfil, status e acessos podem ser mudados aqui.`)
    }
    const [roleId, validClientIds, validExtraRoleIds] = await Promise.all([
      fields.role ? findSystemRoleId(fields.role, organizationId) : null,
      clientIds ? findOrganizationClientIds(clientIds, organizationId) : null,
      extraRoleIds ? findCustomRoleIds(extraRoleIds, organizationId) : null,
    ])
    // Branches must sit inside the clients the user ends up with: the ones sent now, else the current ones.
    const validBranchIds = branchIds
      ? await findClientBranchIds(branchIds, validClientIds ?? (await this.getAllowedClientIds(id)), organizationId)
      : null
    const account = shared
      ? current.organizationId === organizationId && fields.role
        ? { role: fields.role }
        : {}
      : fields
    // The membership goes first: it aborts the whole transaction if the account isn't of this organization.
    const [, user] = await prisma.$transaction([
      prisma.userOrganization.update({
        where: { userId_organizationId: { userId: id, organizationId } },
        data: {
          ...(fields.role ? { role: fields.role } : {}),
          ...(fields.status !== undefined ? { status: fields.status } : {}),
        },
      }),
      prisma.user.update({ where: { id }, data: { ...account, updatedAt: new Date() } }),
      // Swaps the profile's system role; custom roles linked to the user are kept.
      ...(roleId
        ? [
            prisma.userRole.deleteMany({ where: { userId: id, roleId: { not: roleId }, role: { isSystem: true, organizationId } } }),
            prisma.userRole.upsert({
              where: { userId_roleId: { userId: id, roleId } },
              update: {},
              create: { userId: id, roleId },
            }),
          ]
        : []),
      // Replaces the custom roles; the profile's system role above is not touched.
      ...(validExtraRoleIds
        ? [
            prisma.userRole.deleteMany({ where: { userId: id, role: { isSystem: false, organizationId } } }),
            prisma.userRole.createMany({
              data: validExtraRoleIds.map((extraId) => ({ userId: id, roleId: extraId })),
              skipDuplicates: true,
            }),
          ]
        : []),
      ...(validClientIds ? replaceClientAccess(id, validClientIds, organizationId) : []),
      ...(validBranchIds ? replaceBranchAccess(id, validBranchIds, organizationId) : []),
    ])
    // A deactivated account, or one whose login address someone else changed, must not keep a
    // path into the person's Google Calendar.
    if ((!shared && input.status === false) || emailChanged) await googleCalendarService.disconnect(id)
    return omitPassword(user)
  },

  /** For a shared account, "delete" only removes it from this organization. */
  async softDelete(id: string, organizationId: string) {
    if ((await membershipsOf(id, organizationId)).length > 1) {
      await removeMembership(id, organizationId)
      return null
    }
    const user = await userRepository.softDelete(id, organizationId)
    await googleCalendarService.disconnect(id)
    return omitPassword(user)
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    const shared = (await membershipsOf(id, organizationId)).length > 1
    const membership = prisma.userOrganization.update({
      where: { userId_organizationId: { userId: id, organizationId } },
      data: { status },
    })
    if (shared) {
      await prisma.$transaction([membership, prisma.user.update({ where: { id }, data: { updatedAt: new Date() } })])
      return null
    }
    const user = await userRepository.setStatus(id, status, organizationId)
    await membership
    if (!status) await googleCalendarService.disconnect(id)
    return omitPassword(user)
  },

  async restore(id: string, organizationId: string) {
    return omitPassword(await userRepository.restore(id, organizationId))
  },

  async bulkSoftDelete(ids: string[], organizationId: string) {
    const rows = await prisma.userOrganization.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, organizationId: true },
    })
    const members = ids.filter((id) => rows.some((r) => r.userId === id && r.organizationId === organizationId))
    const shared = members.filter((id) => rows.filter((r) => r.userId === id).length > 1)
    for (const id of shared) await removeMembership(id, organizationId)
    const own = members.filter((id) => !shared.includes(id))
    const result = await userRepository.bulkSoftDelete(own, organizationId)
    await googleCalendarService.disconnectMany(result.deletedIds)
    const deletedIds = [...shared, ...result.deletedIds]
    return { ...result, deletedIds, deletedCount: deletedIds.length }
  },

  async bulkRestore(ids: string[], organizationId: string) {
    return userRepository.bulkRestore(ids, organizationId)
  },

  /** Admin-initiated reset: sets a temporary password and forces the user to pick a new one at next login. */
  async resetPassword(id: string, temporaryPassword: string, organizationId: string) {
    // The temporary password opens every organization of the account.
    if ((await membershipsOf(id, organizationId)).length > 1) {
      throw new Error(`${SHARED}: só a própria pessoa redefine a senha, em “Esqueci minha senha”.`)
    }
    const hashedPassword = await hashPassword(temporaryPassword, organizationId)
    // passwordChangedAt drops the user's open sessions — they must sign in with the temporary password.
    const user = await userRepository.update(
      id,
      { password: hashedPassword, changePassword: true, passwordChangedAt: new Date() },
      organizationId
    )
    // Whoever reset it can now sign in as this user: their Google Calendar must not come with it.
    await googleCalendarService.disconnect(id)
    return omitPassword(user)
  },
}
