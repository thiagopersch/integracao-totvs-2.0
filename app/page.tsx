import { Suspense } from "react"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { auth } from "@/auth"
import { HOME_DEFAULT } from "@/lib/preferences"
import { canOpenNavItem, findNavItemByPathname } from "@/lib/nav-items"
import { preferenceService } from "@/services/preference.service"

/** "/" is where login lands: the page the user chose on the profile, or the dashboard. */
export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeRedirect />
    </Suspense>
  )
}

async function HomeRedirect(): Promise<never> {
  await connection()
  const session = await auth()
  const home = session?.user ? (await preferenceService.getAll(session.user.id, session.user.organizationId)).home : undefined
  // A page the user no longer has access to falls back to the default.
  const item = typeof home === "string" ? findNavItemByPathname(home) : undefined
  redirect(item && canOpenNavItem(item, session!.user.permissions ?? []) ? item.href : HOME_DEFAULT)
}
