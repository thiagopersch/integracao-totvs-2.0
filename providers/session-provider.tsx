"use client"

import type { Session } from "next-auth"
import { SessionProvider as NextAuthSessionProvider } from "next-auth/react"

/**
 * Auth.js session context, mounted only by the dashboard layout, which passes the session it already
 * read on the server: `useSession()` is ready on the first paint with no /api/auth/session call.
 * Don't add a second provider above it — each one refetches the session (in every open tab).
 */
export function SessionProvider({ children, session }: { children: React.ReactNode; session?: Session | null }) {
  return (
    <NextAuthSessionProvider session={session ?? undefined} refetchOnWindowFocus={session === undefined}>
      {children}
    </NextAuthSessionProvider>
  )
}
