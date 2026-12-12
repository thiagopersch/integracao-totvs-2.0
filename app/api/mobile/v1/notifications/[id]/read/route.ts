import { markNotificationAsRead } from "@/actions/notifications"
import { mobileRoute, unwrapAction } from "@/lib/mobile-api"

export const POST = mobileRoute<{ id: string }>(async (_request, { id }) => {
  unwrapAction(await markNotificationAsRead(id))
  return { ok: true }
})
