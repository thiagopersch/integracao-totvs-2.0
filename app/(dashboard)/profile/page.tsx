import { Suspense } from "react"
import { redirect } from "next/navigation"
import { authService } from "@/services/auth.service"
import { loginHistoryService } from "@/services/login-history.service"
import { SessionsCard } from "@/components/shared/sessions-card"
import { twoFactorService } from "@/services/two-factor.service"
import { TwoFactorCard } from "@/components/shared/two-factor-card"
import { getRequestContext } from "@/lib/tenant"
import { ProfileForm } from "@/components/shared/profile-form"
import { notificationService } from "@/services/notification.service"
import { PageHeader } from "@/components/shared/page-header"
import { FormSkeleton } from "@/components/shared/skeletons"
import { GoogleConnectionCard } from "@/components/agenda/google-connection-card"
import { MyCalendarsCard, type MyCalendarOption } from "@/components/agenda/my-calendars-card"
import { agendaService } from "@/services/agenda.service"
import { userCalendarService } from "@/services/user-calendar.service"
import { googleCalendarService } from "@/services/google-calendar.service"
import { hasPermission } from "@/lib/permissions"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

export default function ProfilePage() {
  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Perfil" description="Gerencie seus dados e sua senha" />
      <Suspense fallback={<FormSkeleton />}>
        <ProfileContent />
      </Suspense>
      <Suspense fallback={null}>
        <TwoFactorContent />
      </Suspense>
      <Suspense fallback={null}>
        <LoginsContent />
      </Suspense>
      <Suspense fallback={null}>
        <GoogleAgendaContent />
      </Suspense>
    </div>
  )
}

async function ProfileContent() {
  const { userId, permissions } = await getRequestContext();
  const [user, settings] = await Promise.all([authService.getUserById(userId), notificationService.getSettings(userId)]);
  if (!user) redirect("/login");

  const emailNotifications = settings.some((s) => s.channel === "EMAIL" && s.enabled);
  return <ProfileForm user={user} permissions={permissions} initialEmailNotifications={emailNotifications} />
}

async function TwoFactorContent() {
  const { userId } = await getRequestContext()
  const { available, enabled } = await twoFactorService.status(userId)
  return available ? <TwoFactorCard enabled={enabled} /> : null
}

async function LoginsContent() {
  const { userId } = await getRequestContext()
  const logins = await loginHistoryService.recent(userId)
  return <SessionsCard logins={logins} />
}

async function GoogleAgendaContent() {
  const { userId, organizationId, permissions } = await getRequestContext()
  if (!hasPermission(permissions, "agenda", "read")) return null
  // The profile must keep working on a database without the Agenda tables yet.
  const status = await googleCalendarService.getStatus(userId, organizationId).catch((error) => {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Google Agenda", error)
    return null
  })
  if (!status) return null

  // The user picks which of their Google calendars are theirs (only possible while connected).
  let calendars: MyCalendarOption[] | null = null
  if (status.connected) {
    try {
      const session = await googleCalendarService.open(userId, organizationId)
      calendars = (await agendaService.listAllCalendars(session)).map((c) => ({ id: c.id, name: c.name, primary: c.primary, color: c.color }))
    } catch {
      // Expired grant or Google unavailable: the connection card already explains it.
    }
  }
  const selected = calendars ? (await userCalendarService.list(userId)).map((c) => c.calendarId) : []
  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <GoogleConnectionCard status={status} />
      {calendars && <MyCalendarsCard options={calendars} selected={selected} />}
    </div>
  )
}
