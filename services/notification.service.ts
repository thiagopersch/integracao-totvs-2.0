import { prisma } from "@/lib/prisma"
import { emitToUser } from "@/lib/notification-events"
import { sendEmail } from "@/lib/mailer"
import { digestText, NO_EMAIL_PREFERENCE, readEmailPreference } from "@/lib/email-preferences"
import { eventForNotificationType } from "@/lib/message-templates/events"
import { buildFailureVars, buildGeneralVars, buildNotificationVars } from "@/lib/message-templates/vars-builder"
import { webhookService } from "@/services/webhook.service"
import { messageRenderService } from "@/services/message-render.service"
import type { Notification, NotificationChannel, Prisma, UserRoleLevel } from "@/generated/prisma/client"
import { safeOrderBy } from "@/lib/sort"

/**
 * Live-pushes each new row over SSE (see app/api/notifications/stream/route.ts) and, for
 * recipients who opted into the EMAIL channel (NotificationSetting, opt-in — no row means
 * disabled), queues the e-mail copy (lib/jobs, "notification.email"). Email failures are logged
 * inside sendEmail and never undo the in-app notification.
 */
async function dispatch(notifications: Notification[]): Promise<void> {
  if (notifications.length === 0) return

  await Promise.all(
    notifications.map((notification) =>
      emitToUser(notification.userId, notification).catch((err) => {
        console.error("[notification.service] failed to publish live notification:", err)
      })
    )
  )

  await webhookService.forward(notifications)

  // E-mail copies leave the request: one background job per organization (QStash in production,
  // `after()` locally) — SMTP latency no longer holds up the action that created the notification.
  const userIds = [...new Set(notifications.map((n) => n.userId))]
  const emailSettings = await prisma.notificationSetting.findMany({
    where: { userId: { in: userIds }, channel: "EMAIL", enabled: true },
    select: { userId: true },
  })
  const emailEnabledUserIds = new Set(emailSettings.map((s) => s.userId))
  if (emailEnabledUserIds.size === 0) return

  const idsByOrg = new Map<string, string[]>()
  for (const n of notifications) {
    if (!emailEnabledUserIds.has(n.userId)) continue
    idsByOrg.set(n.organizationId, [...(idsByOrg.get(n.organizationId) ?? []), n.id])
  }
  const { enqueue } = await import("@/lib/jobs")
  for (const [organizationId, notificationIds] of idsByOrg) {
    await enqueue("notification.email", { notificationIds }, { organizationId }).catch((error) => {
      console.error("[notification.service] failed to enqueue notification e-mails:", error)
    })
  }
}

/** Sends the e-mail copy of each notification whose recipient opted into the EMAIL channel. */
async function sendNotificationEmails(notificationIds: string[]): Promise<number> {
  if (notificationIds.length === 0) return 0
  const notifications = await prisma.notification.findMany({ where: { id: { in: notificationIds } } })
  const userIds = [...new Set(notifications.map((n) => n.userId))]
  const users = await prisma.user.findMany({
    where: { id: { in: userIds }, notificationSettings: { some: { channel: "EMAIL", enabled: true } } },
    select: { id: true, email: true, name: true },
  })
  const userById = new Map(users.map((u) => [u.id, u]))
  const preferences = await prisma.userPreference.findMany({ where: { userId: { in: userIds }, key: "email" } })
  const preferenceByUser = new Map(preferences.map((p) => [p.userId, readEmailPreference(p.value)]))

  let sent = 0
  await Promise.all(
    notifications.map(async (n) => {
      const user = userById.get(n.userId)
      if (!user?.email) return
      const preference = preferenceByUser.get(n.userId) ?? NO_EMAIL_PREFERENCE
      // Muted types never go by e-mail; digest users get them once a day (sendDailyDigests).
      if (preference.digest || preference.muted.includes(eventForNotificationType(n.type))) return
      const templated = await renderNotificationEmail(n, user)
      const status = templated
        ? await sendEmail(n.organizationId, user.email, templated.subject, templated.text, n.userId, {
            html: templated.html,
          })
        : await sendEmail(n.organizationId, user.email, n.title, n.body, n.userId)
      if (status === "SENT") sent++
    })
  )
  return sent
}

/** One e-mail a day with what arrived since the last one, for users who asked for it. */
async function sendDailyDigests(now = new Date()): Promise<{ sent: number }> {
  const preferences = await prisma.userPreference.findMany({
    where: { key: "email", user: { status: true, deletedAt: null, notificationSettings: { some: { channel: "EMAIL", enabled: true } } } },
    select: { userId: true, value: true, user: { select: { email: true, organizationId: true } } },
  })
  let sent = 0
  for (const { userId, value, user } of preferences) {
    const preference = readEmailPreference(value)
    if (!preference.digest) continue
    const last = await prisma.userPreference.findUnique({ where: { userId_key: { userId, key: "emailDigestSentAt" } } })
    // Never more than two days back, so turning the digest on doesn't dump the whole history.
    const floor = now.getTime() - 48 * 3_600_000
    const since = new Date(Math.max(floor, last ? Date.parse(String(last.value)) : now.getTime() - 24 * 3_600_000))
    const items = (
      await prisma.notification.findMany({
        where: { userId, createdAt: { gt: since, lte: now } },
        orderBy: { createdAt: "asc" },
        take: 100,
      })
    ).filter((n) => !preference.muted.includes(eventForNotificationType(n.type)))
    if (items.length === 0) continue
    const status = await sendEmail(user.organizationId, user.email, `Resumo do dia: ${items.length} aviso(s)`, digestText(items), userId)
    if (status !== "SENT") continue
    sent++
    await prisma.userPreference.upsert({
      where: { userId_key: { userId, key: "emailDigestSentAt" } },
      create: { userId, key: "emailDigestSentAt", value: now.toISOString() },
      update: { value: now.toISOString() },
    })
  }
  return { sent }
}

/** TBC address for failure emails: the backup filter's TBC, or the URL the SOAP call hit. */
async function resolveTbcLink(data: Record<string, unknown>): Promise<string | null> {
  if (typeof data.filterId === "string") {
    const filter = await prisma.filter.findUnique({
      where: { id: data.filterId },
      select: { tbc: { select: { link: true } } },
    })
    if (filter?.tbc?.link) return filter.tbc.link
  }
  return typeof data.url === "string" ? data.url : null
}

/** Email for a notification through the organization's active template for its event (see
 *  lib/message-templates/events.ts) — null when there's none, keeping the plain-text email. */
async function renderNotificationEmail(notification: Notification, user: { email: string; name: string }) {
  // The notification type's own template; without one, the organization's "Geral" template (as before
  // each type had its own event); without either, the plain-text email.
  let event = eventForNotificationType(notification.type)
  if (!(await messageRenderService.hasActiveEmailTemplate(notification.organizationId, event))) {
    event = "GENERAL"
    if (!(await messageRenderService.hasActiveEmailTemplate(notification.organizationId, event))) return null
  }
  const data = (notification.data ?? {}) as Record<string, unknown>
  return messageRenderService.renderEmail(notification.organizationId, event, {
    ...buildFailureVars(data, { occurredAt: notification.createdAt, tbcLink: await resolveTbcLink(data) }),
    ...buildNotificationVars(data),
    ...buildGeneralVars({
      title: notification.title,
      message: notification.body,
      recipientName: user.name,
      recipientEmail: user.email,
    }),
  })
}

export const notificationService = {
  sendEmails: sendNotificationEmails,
  sendDailyDigests,

  async list(
    organizationId: string,
    userId: string,
    page = 1,
    pageSize = 20,
    unreadOnly = false,
    sort?: { field: string; direction: "asc" | "desc" },
    /** Notifications about a client the user no longer has (access revoked after they were sent) are hidden. Omit for admins. */
    allowedClientIds?: string[]
  ) {
    const outOfScope = allowedClientIds
      ? (
          await prisma.client.findMany({
            where: { organizationId, id: { notIn: allowedClientIds } },
            select: { id: true },
          })
        ).map((c) => c.id)
      : []
    const visible = outOfScope.length
      ? { NOT: { OR: outOfScope.map((id) => ({ data: { path: ["clientId"], equals: id } })) } }
      : {}
    const where = { organizationId, userId, ...visible, ...(unreadOnly ? { readAt: null } : {}) }
    const orderBy = sort ? safeOrderBy(sort) : { createdAt: "desc" as const }
    const [data, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { organizationId, userId, ...visible, readAt: null } }),
    ])

    return {
      data,
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      unreadCount,
    }
  },

  async create(data: {
    organizationId: string
    userId: string
    type: string
    title: string
    body: string
    data?: Record<string, unknown>
  }) {
    const notification = await prisma.notification.create({
      data: { ...data, data: data.data as Prisma.InputJsonValue },
    })
    await dispatch([notification])
    return notification
  },

  /**
   * Fans a single event out to every active user in the organization (minus the user who
   * triggered it, if any) — the one place that turns an audited/system event into something
   * everyone actually sees in the bell/notifications page.
   */
  async broadcastToOrganization(
    organizationId: string,
    payload: { type: string; title: string; body: string; data?: Record<string, unknown> },
    excludeUserId?: string
  ) {
    const users = await prisma.user.findMany({
      where: {
        organizationId,
        status: true,
        deletedAt: null,
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true },
    })
    if (users.length === 0) return

    const notifications = await prisma.notification.createManyAndReturn({
      data: users.map((u) => ({
        organizationId,
        userId: u.id,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        data: payload.data as Prisma.InputJsonValue,
      })),
    })
    await dispatch(notifications)
  },

  /**
   * Fans an event out only to who it concerns: admins, the users the client is released to
   * (`UserClient`), and the owner of the thing that happened (e.g. who created a report schedule).
   * An event with no client and no owner reaches the admins alone. `excludeUserId` is who caused it.
   */
  async broadcastForEvent(
    organizationId: string,
    audience: { clientId?: string | null; clientIds?: string[]; ownerUserId?: string | null },
    payload: { type: string; title: string; body: string; data?: Record<string, unknown> },
    excludeUserId?: string
  ) {
    const clientIds = [...(audience.clientIds ?? []), ...(audience.clientId ? [audience.clientId] : [])]
    const users = await prisma.user.findMany({
      where: {
        organizationId,
        status: true,
        deletedAt: null,
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        OR: [
          ...(clientIds.length ? [{ allowedClients: { some: { clientId: { in: clientIds } } } }] : []),
          ...(audience.ownerUserId ? [{ id: audience.ownerUserId }] : []),
        ],
      },
      select: { id: true },
    })
    if (users.length === 0) return

    const notifications = await prisma.notification.createManyAndReturn({
      data: users.map((u) => ({
        organizationId,
        userId: u.id,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        data: payload.data as Prisma.InputJsonValue,
      })),
    })
    await dispatch(notifications)
  },

  /** Same as broadcastToOrganization, but scoped to a single role (e.g. security alerts for admins only). */
  /** Fans an event out to the active users linked to a client (UserClient) — the same audience that
   *  can see that client's data, so client-specific alerts don't leak to users without access. */
  async broadcastToClientUsers(
    organizationId: string,
    clientId: string,
    payload: { type: string; title: string; body: string; data?: Record<string, unknown> }
  ) {
    const users = await prisma.user.findMany({
      where: { organizationId, status: true, deletedAt: null, allowedClients: { some: { clientId } } },
      select: { id: true },
    })
    if (users.length === 0) return

    const notifications = await prisma.notification.createManyAndReturn({
      data: users.map((u) => ({
        organizationId,
        userId: u.id,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        data: payload.data as Prisma.InputJsonValue,
      })),
    })
    await dispatch(notifications)
  },

  async broadcastToRole(
    organizationId: string,
    role: UserRoleLevel,
    payload: { type: string; title: string; body: string; data?: Record<string, unknown> }
  ) {
    const users = await prisma.user.findMany({
      where: { organizationId, role, status: true, deletedAt: null },
      select: { id: true },
    })
    if (users.length === 0) return

    const notifications = await prisma.notification.createManyAndReturn({
      data: users.map((u) => ({
        organizationId,
        userId: u.id,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        data: payload.data as Prisma.InputJsonValue,
      })),
    })
    await dispatch(notifications)
  },

  /** In-app is always on (there's no row/toggle for it); only opt-in channels like EMAIL show up here. */
  async getSettings(userId: string) {
    return prisma.notificationSetting.findMany({ where: { userId } })
  },

  async setChannelEnabled(userId: string, channel: NotificationChannel, enabled: boolean) {
    return prisma.notificationSetting.upsert({
      where: { userId_channel: { userId, channel } },
      update: { enabled },
      create: { userId, channel, enabled },
    })
  },

  async markAsRead(id: string, userId: string) {
    return prisma.notification.update({ where: { id, userId }, data: { readAt: new Date() } })
  },

  async markAllAsRead(organizationId: string, userId: string) {
    return prisma.notification.updateMany({
      where: { organizationId, userId, readAt: null },
      data: { readAt: new Date() },
    })
  },
}
