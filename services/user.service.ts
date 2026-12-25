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

  /** The user's own settings and history. They never block deleting/deactivating the account —
   *  only live responsibilities do (analyst link, project manager/member, task or risk owner). */
  protected override ownedModels() {
    return [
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
function replaceBranchAccess(userId: string, branchIds: string[]) {
  return [
    prisma.userBranch.deleteMany({ where: { userId } }),
    prisma.userBranch.createMany({ data: branchIds.map((branchId) => ({ userId, branchId })) }),
  ] as const
}

/** Operations that replace a user's client access, to run inside a transaction. */
function replaceClientAccess(userId: string, clientIds: string[]) {
  return [
    prisma.userClient.deleteMany({ where: { userId } }),
    prisma.userClient.createMany({ data: clientIds.map((clientId) => ({ userId, clientId })) }),
  ] as const
}

export const userService = {
  async list(params: Parameters<typeof userRepository.findAll>[0], organizationId: string) {
    const result = await userRepository.findAll(params, organizationId)
    return { ...result, data: result.data.map((u) => omitPassword(u)) }
  },

  /** Groups the assigned clients per user, for annotating a list of users with their access scope. */
  async getAllowedClientsForUsers(userIds: string[]) {
    if (userIds.length === 0) return {} as Record<string, { id: string; name: string }[]>
    const rows = await prisma.userClient.findMany({
      where: { userId: { in: userIds } },
      include: { client: { select: { id: true, name: true } } },
    })
    const map: Record<string, { id: string; name: string }[]> = {}
    for (const row of rows) {
      ;(map[row.userId] ??= []).push(row.client)
    }
    return map
  },

  /** Groups the branch restrictions per user, for the user form (a client with none = every branch). */
  async getAllowedBranchesForUsers(userIds: string[]) {
    const map: Record<string, { id: string; name: string; clientId: string }[]> = {}
    if (userIds.length === 0) return map
    const rows = await prisma.userBranch.findMany({
      where: { userId: { in: userIds }, branch: { deletedAt: null } },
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
  async getExtraRolesForUsers(userIds: string[]) {
    const map: Record<string, { id: string; name: string }[]> = {}
    if (userIds.length === 0) return map
    const rows = await prisma.userRole.findMany({
      where: { userId: { in: userIds }, role: { isSystem: false } },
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
    const target = await prisma.user.findFirst({ where: { id: userId, organizationId }, select: { id: true } })
    if (!target) throw new Error("Usuário não encontrado")
    const validIds = await findOrganizationClientIds(clientIds, organizationId)

    await prisma.$transaction([
      ...replaceClientAccess(userId, validIds),
      // Bumps the access stamp: the user's open sessions reload on their next request.
      prisma.user.update({ where: { id: userId }, data: { updatedAt: new Date() } }),
    ])
    return validIds
  },

  async getById(id: string, organizationId: string) {
    return omitPassword(await userRepository.findById(id, organizationId))
  },

  async create(input: CreateUserInput, organizationId: string) {
    if (await isEmailTaken(input.email)) {
      throw new Error("E-mail já cadastrado")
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
    let emailChanged = false
    if (input.email) {
      const current = await prisma.user.findFirst({ where: { id, organizationId }, select: { email: true } })
      emailChanged = !!current && current.email !== input.email
      if (current?.email !== input.email && (await isEmailTaken(input.email, id))) {
        throw new Error("E-mail já cadastrado")
      }
    }
    const { clientIds, branchIds, extraRoleIds, ...fields } = input
    const [roleId, validClientIds, validExtraRoleIds] = await Promise.all([
      fields.role ? findSystemRoleId(fields.role, organizationId) : null,
      clientIds ? findOrganizationClientIds(clientIds, organizationId) : null,
      extraRoleIds ? findCustomRoleIds(extraRoleIds, organizationId) : null,
    ])
    // Branches must sit inside the clients the user ends up with: the ones sent now, else the current ones.
    const validBranchIds = branchIds
      ? await findClientBranchIds(branchIds, validClientIds ?? (await this.getAllowedClientIds(id)), organizationId)
      : null
    // The user update goes first: scoped by organization, it aborts the whole transaction otherwise.
    const [user] = await prisma.$transaction([
      prisma.user.update({ where: { id, organizationId }, data: { ...fields, updatedAt: new Date() } }),
      // Swaps the profile's system role; custom roles linked to the user are kept.
      ...(roleId
        ? [
            prisma.userRole.deleteMany({ where: { userId: id, roleId: { not: roleId }, role: { isSystem: true } } }),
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
            prisma.userRole.deleteMany({ where: { userId: id, role: { isSystem: false } } }),
            prisma.userRole.createMany({
              data: validExtraRoleIds.map((extraId) => ({ userId: id, roleId: extraId })),
              skipDuplicates: true,
            }),
          ]
        : []),
      ...(validClientIds ? replaceClientAccess(id, validClientIds) : []),
      ...(validBranchIds ? replaceBranchAccess(id, validBranchIds) : []),
    ])
    // A deactivated account, or one whose login address someone else changed, must not keep a
    // path into the person's Google Calendar.
    if (input.status === false || emailChanged) await googleCalendarService.disconnect(id)
    return omitPassword(user)
  },

  async softDelete(id: string, organizationId: string) {
    const user = await userRepository.softDelete(id, organizationId)
    await googleCalendarService.disconnect(id)
    return omitPassword(user)
  },

  async setStatus(id: string, status: boolean, organizationId: string) {
    const user = await userRepository.setStatus(id, status, organizationId)
    if (!status) await googleCalendarService.disconnect(id)
    return omitPassword(user)
  },

  async restore(id: string, organizationId: string) {
    return omitPassword(await userRepository.restore(id, organizationId))
  },

  async bulkSoftDelete(ids: string[], organizationId: string) {
    const result = await userRepository.bulkSoftDelete(ids, organizationId)
    await googleCalendarService.disconnectMany(result.deletedIds)
    return result
  },

  async bulkRestore(ids: string[], organizationId: string) {
    return userRepository.bulkRestore(ids, organizationId)
  },

  /** Admin-initiated reset: sets a temporary password and forces the user to pick a new one at next login. */
  async resetPassword(id: string, temporaryPassword: string, organizationId: string) {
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
