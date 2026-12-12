import { markAllNotificationsAsRead } from "@/actions/notifications"
import { mobileRoute, unwrapAction } from "@/lib/mobile-api"

export const POST = mobileRoute(async () => {
  unwrapAction(await markAllNotificationsAsRead())
  return { ok: true }
})
