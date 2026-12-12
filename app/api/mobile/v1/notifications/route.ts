import { listNotifications } from "@/actions/notifications"
import { mobileRoute, pageFromQuery } from "@/lib/mobile-api"

/** The user's notifications, newest first; `?unread=true` = unread only. Always returns `unreadCount`. */
export const GET = mobileRoute(async (request) => {
  const params = request.nextUrl.searchParams
  const { page, pageSize } = pageFromQuery(params)
  const { data, meta, unreadCount } = await listNotifications(page, pageSize, params.get("unread") === "true")
  return {
    data: data.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      data: n.data,
      readAt: n.readAt,
      createdAt: n.createdAt,
    })),
    meta,
    unreadCount,
  }
})
