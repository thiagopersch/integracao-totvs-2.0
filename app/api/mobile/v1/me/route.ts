import { updateProfileAction } from "@/actions/auth/profile"
import { findLinkedAnalystId } from "@/lib/demand-scope"
import { canOpenNavItem, navGroups } from "@/lib/nav-items"
import {
  MobileApiError,
  mobileRoute,
  readJson,
  requireActiveMobileSession,
  requireMobileSession,
  serializeSession,
  toFormData,
  unwrapAction,
} from "@/lib/mobile-api"

/** The web sidebar (lib/nav-items.ts) cut to what this permission set opens: the app's module menu. */
function visibleNav(permissions: string[]) {
  return navGroups
    .map((group) => ({
      label: group.label,
      icon: group.icon,
      items: group.items
        .filter((item) => !item.hidden && canOpenNavItem(item, permissions))
        .map(({ href, label, icon, subgroup }) => ({ href, label, icon, subgroup: subgroup ?? null })),
    }))
    .filter((group) => group.items.length > 0)
}

/** Current profile + permissions (the app hides what the user can't open) + linked analyst + menu. */
export const GET = mobileRoute(async (request) => {
  const session = await requireMobileSession(request)
  const analystId = await findLinkedAnalystId(session.user.id, session.user.organizationId)
  return { user: serializeSession(session), analystId, nav: visibleNav(session.permissions) }
})

/** Profile name. */
export const PATCH = mobileRoute(async (request) => {
  const session = await requireActiveMobileSession(request)
  const body = await readJson<{ name?: unknown }>(request)
  if (typeof body.name !== "string")
    throw new MobileApiError(422, "VALIDATION", "Informe o nome.", { errors: { name: ["Informe o nome"] } })
  const name = body.name.trim()
  unwrapAction(await updateProfileAction(toFormData({ name, image: session.user.image ?? "" })))
  // The session was read before the update (and is memoized for the request): patch the new name in.
  return { user: serializeSession({ ...session, user: { ...session.user, name } }) }
})
