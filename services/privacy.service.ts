import { userService } from "@/services/user.service"
import { anonymousIdentity } from "@/lib/anonymize"
import { prisma } from "@/lib/prisma"

const byEmail = (email: string) => ({ equals: email, mode: "insensitive" as const })

export const privacyService = {
  /** Every record of the organization registered with this e-mail. No secrets (password, 2FA) are read. */
  async find(organizationId: string, email: string) {
    const [users, requesters, contacts, analysts] = await Promise.all([
      prisma.user.findMany({
        where: { memberships: { some: { organizationId } }, email: byEmail(email) },
        select: { id: true, name: true, email: true, image: true, status: true, createdAt: true, lastAccessAt: true, deletedAt: true, memberships: { select: { organizationId: true, status: true } } },
      }),
      prisma.requester.findMany({
        where: { organizationId, email: byEmail(email) },
        select: { id: true, name: true, email: true, phone: true, createdAt: true, deletedAt: true },
      }),
      prisma.clientContact.findMany({
        where: { client: { organizationId }, email: byEmail(email) },
        select: { id: true, name: true, email: true, phone: true, role: true, notes: true, createdAt: true, client: { select: { name: true } } },
      }),
      prisma.analyst.findMany({
        where: { organizationId, email: byEmail(email) },
        select: { id: true, name: true, email: true, phone: true, role: true, team: true, createdAt: true, deletedAt: true },
      }),
    ])
    return { users, requesters, contacts, analysts }
  },

  /**
   * Replaces name, e-mail, phone and photo; the records stay, so hours, demands and history keep adding up.
   * A user who can still sign in is refused: deactivate them first.
   */
  async anonymize(organizationId: string, email: string) {
    const found = await this.find(organizationId, email)
    // An account shared with other organizations isn't this organization's to rewrite: it only loses the link.
    const shared = found.users.filter((u) => u.memberships.length > 1)
    const own = found.users.filter((u) => u.memberships.length <= 1)
    const activeHere = shared.some((u) => u.memberships.some((m) => m.organizationId === organizationId && m.status))
    if (activeHere || own.some((u) => u.status && !u.deletedAt)) {
      throw new Error("Há um usuário ativo com este e-mail. Desative-o em Usuários antes de anonimizar.")
    }
    await prisma.$transaction([
      ...own.map((u) =>
        prisma.user.update({ where: { id: u.id }, data: { ...anonymousIdentity(u.id), image: null, status: false, sessionsRevokedAt: new Date() } })
      ),
      ...found.requesters.map((r) => prisma.requester.update({ where: { id: r.id }, data: { ...anonymousIdentity(r.id), phone: null } })),
      ...found.contacts.map((c) =>
        prisma.clientContact.update({ where: { id: c.id }, data: { ...anonymousIdentity(c.id), phone: null, notes: null } })
      ),
      ...found.analysts.map((a) =>
        prisma.analyst.update({ where: { id: a.id }, data: { ...anonymousIdentity(a.id), phone: null, photo: null } })
      ),
    ])
    for (const user of shared) await userService.softDelete(user.id, organizationId)
    const ids = [...found.users, ...found.requesters, ...found.contacts, ...found.analysts].map((r) => r.id)
    return { count: ids.length, ids }
  },
}
