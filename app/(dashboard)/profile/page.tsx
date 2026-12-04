import { Suspense } from "react"
import { redirect } from "next/navigation"
import { authService } from "@/services/auth.service"
import { getRequestContext } from "@/lib/tenant"
import { ProfileForm } from "@/components/shared/profile-form"
import { notificationService } from "@/services/notification.service"
import { PageHeader } from "@/components/shared/page-header"
import { FormSkeleton } from "@/components/shared/skeletons"
import { GoogleConnectionCard } from "@/components/agenda/google-connection-card"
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
        <GoogleAgendaContent />
      </Suspense>
    </div>
  )
}

async function ProfileContent() {
  const { userId } = await getRequestContext();
  const [user, settings] = await Promise.all([authService.getUserById(userId), notificationService.getSettings(userId)]);
  if (!user) redirect("/login");

  const emailNotifications = settings.some((s) => s.channel === "EMAIL" && s.enabled);
  return <ProfileForm user={user} initialEmailNotifications={emailNotifications} />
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
  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <GoogleConnectionCard status={status} />
    </div>
  )
}
