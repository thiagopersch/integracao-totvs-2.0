import { disconnectGoogleCalendar } from "@/actions/agenda"
import { updateProfileAction, updateThemeColorAction } from "@/actions/auth/profile"
import { updateNotificationSetting } from "@/actions/notifications"
import { authService } from "@/services/auth.service"
import { notificationService } from "@/services/notification.service"
import { MobileApiError } from "@/lib/mobile-api"
import { rpc, str, type RpcModule } from "../define"

/** The web's Perfil page: every procedure acts only on the signed-in user. */
export const account: RpcModule = {
  "account.profile": rpc("session", async (ctx) => {
    const [user, settings] = await Promise.all([
      authService.getUserById(ctx.userId),
      notificationService.getSettings(ctx.userId),
    ])
    if (!user) throw new MobileApiError(404, "NOT_FOUND", "Usuário não encontrado.")
    return {
      name: user.name,
      email: user.email,
      image: user.image ?? null,
      emailNotifications: settings.some((s) => s.channel === "EMAIL" && s.enabled),
    }
  }),
  "account.update": rpc(
    "session",
    async (_ctx, form: FormData) => {
      const result = await updateProfileAction(form)
      // The action answers with the whole user record: the app only needs these two.
      return result.success && result.data
        ? { success: true, data: { name: result.data.name, image: result.data.image } }
        : result
    },
    { form: [0] }
  ),
  "account.themeColor": rpc("session", (_ctx, color: unknown) => updateThemeColorAction(str(color))),
  "account.emailNotifications": rpc("session", (_ctx, enabled: unknown) =>
    updateNotificationSetting("EMAIL", enabled === true)
  ),
  "account.disconnectGoogle": rpc(["agenda", "read"], () => disconnectGoogleCalendar()),
}
