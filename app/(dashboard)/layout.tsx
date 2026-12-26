import { Suspense } from "react"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { auth } from "@/auth"
import { getAiAssistantBubbleEnabled } from "@/actions/ai-assistant"
import { DashboardShell, SIDEBAR_COOKIE } from "@/components/shared/dashboard-shell"
import { ShellSkeleton } from "@/components/shared/skeletons/shell-skeleton"
import { visibleNavGroups } from "@/lib/nav-items"
import { isPlatformAdmin } from "@/lib/platform-admin"
import { hasPermission } from "@/lib/permissions"
import { getRequestContext } from "@/lib/tenant"
import { listClientIdsMissingContractType } from "@/queries/contracts"
import { ThemeColorSync } from "@/components/shared/theme-color-sync"
import { SessionProvider } from "@/providers/session-provider"
import { PreferencesProvider } from "@/providers/preferences-provider"
import { preferenceService } from "@/services/preference.service"
import { organizationsOfSession } from "@/queries/organizations"

/**
 * Dashboard shell rendered on the server: the session, the permission-filtered menu, the sidebar
 * state (cookie) and the AI-assistant flag are resolved here, so the first paint is complete and
 * the client never waits on /api/auth/session to draw the navigation.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  )
}

/** Menu entries with registrations still to adjust, by href. */
async function navWarnings(): Promise<Record<string, string>> {
  try {
    const { organizationId, allowedClientIds, permissions } = await getRequestContext()
    if (!hasPermission(permissions, "contracts", "update")) return {}
    const pending = await listClientIdsMissingContractType(organizationId, allowedClientIds)
    return pending.length ? { "/registry/clients": "Existem contratos sem tipo. Ajuste o cadastro." } : {}
  } catch {
    return {}
  }
}

async function Shell({ children }: { children: React.ReactNode }) {
  // auth() builds `new Date()` values (session expiry), which Next refuses to prerender unless the
  // render was already marked dynamic. connection() is instant; the other reads still run together.
  await connection()
  const cookieStore = await cookies()
  const session = await auth()
  const [aiEnabled, warnings, preferences, platformAdmin, organizations] = await Promise.all([
    getAiAssistantBubbleEnabled(),
    navWarnings(),
    session?.user ? preferenceService.getAll(session.user.id, session.user.organizationId) : {},
    session?.user ? isPlatformAdmin(session.user.id).catch(() => false) : false,
    session?.user ? organizationsOfSession(session.user.id, session.user.organizationId) : { options: [], brand: null },
  ])
  const groups = visibleNavGroups(session?.user?.permissions ?? [], platformAdmin)
  const user = {
    name: session?.user?.name ?? "",
    email: session?.user?.email ?? "",
    image: session?.user?.image ?? null,
  }
  return (
    <SessionProvider session={session}>
      <ThemeColorSync themeColor={session?.user?.themeColor} />
      <PreferencesProvider initial={preferences}>
      <DashboardShell
        warnings={warnings}
        groups={groups}
        initialCollapsed={cookieStore.get(SIDEBAR_COOKIE)?.value === "1"}
        aiEnabled={aiEnabled}
        user={user}
        brand={organizations.brand}
        organizations={organizations.options}
        organizationId={session?.user?.organizationId ?? ""}
      >
        <Suspense fallback={null}>{children}</Suspense>
      </DashboardShell>
      </PreferencesProvider>
    </SessionProvider>
  )
}
