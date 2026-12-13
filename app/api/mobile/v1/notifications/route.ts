import { listNotifications } from "@/actions/notifications"
import { ACTION_LABELS } from "@/lib/audit-labels"
import { ENTITY_LABELS } from "@/lib/entity-labels"
import { ERROR_KIND_LABELS, type ErrorKind } from "@/lib/error-kind"
import { mobileRoute, pageFromQuery } from "@/lib/mobile-api"
import { getNotificationCategory } from "@/lib/notification-category"

/** The labels the web's detail dialog shows, resolved here so the app keeps no copy of the tables. */
function labelsOf(type: string, data: unknown) {
  const value = (data ?? {}) as { entity?: string; action?: string; errorKind?: ErrorKind }
  return {
    category: getNotificationCategory(type).label,
    entity: value.entity ? (ENTITY_LABELS[value.entity] ?? value.entity) : null,
    action: value.action ? (ACTION_LABELS[value.action] ?? value.action) : null,
    errorKind: value.errorKind ? (ERROR_KIND_LABELS[value.errorKind] ?? null) : null,
  }
}

/** The user's notifications, newest first; `?unread=true` = unread only. Always returns `unreadCount`. */
export const GET = mobileRoute(async (request) => {
  const params = request.nextUrl.searchParams
  const { page, pageSize } = pageFromQuery(params)
  // Same sortable columns as the web table (notification-table.tsx).
  const [field, direction] = (params.get("sort") ?? "").split(":")
  const sort =
    field === "title" || field === "createdAt"
      ? { field, direction: direction === "asc" ? ("asc" as const) : ("desc" as const) }
      : undefined
  const { data, meta, unreadCount } = await listNotifications(page, pageSize, params.get("unread") === "true", sort)
  return {
    data: data.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      data: n.data,
      readAt: n.readAt,
      createdAt: n.createdAt,
      labels: labelsOf(n.type, n.data),
    })),
    meta,
    unreadCount,
  }
})
