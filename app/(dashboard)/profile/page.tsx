import { Suspense } from "react"
import { redirect } from "next/navigation"
import { authService } from "@/services/auth.service"
import { loginHistoryService } from "@/services/login-history.service"
import { SessionsCard } from "@/components/shared/sessions-card"
import { twoFactorService } from "@/services/two-factor.service"
import { TwoFactorCard } from "@/components/shared/two-factor-card"
import { getRequestContext } from "@/lib/tenant"
import { AppearanceCard, NotificationsCard, PasswordCard, ProfileDataCard } from "@/components/shared/profile-form"
import { SectionTabs, type Section } from "@/components/shared/section-tabs"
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
    </div>
  )
}

async function ProfileContent() {
  const { userId, organizationId, permissions } = await getRequestContext();
  const [user, settings, twoFactor] = await Promise.all([
    authService.getUserById(userId),
    notificationService.getSettings(userId),
    twoFactorService.status(userId),
  ]);
  if (!user) redirect("/login");

  const emailNotifications = settings.some((s) => s.channel === "EMAIL" && s.enabled);
  // The profile must keep working on a database without the Agenda tables yet.
  const agenda = hasPermission(permissions, "agenda", "read")
    ? await googleCalendarService.getStatus(userId, organizationId).catch((error) => {
        if (!isMissingTableError(error)) throw error
        logMigrationPending("Google Agenda", error)
        return null
      })
    : null

  const sections: Section[] = [
    { value: "identification", label: "Identificação", content: <ProfileDataCard user={user} permissions={permissions} /> },
    {
      value: "security",
      label: "Segurança",
      items: [
        { value: "password", label: "Alterar senha", content: <PasswordCard /> },
        ...(twoFactor.available
          ? [{ value: "two-factor", label: "Verificação em duas etapas", content: <TwoFactorCard enabled={twoFactor.enabled} /> }]
          : []),
        {
          value: "logins",
          label: "Acessos recentes",
          content: (
            <Suspense fallback={<FormSkeleton />}>
              <LoginsContent />
            </Suspense>
          ),
        },
      ],
    },
    { value: "appearance", label: "Identidade visual", content: <AppearanceCard /> },
    { value: "notifications", label: "Notificações", content: <NotificationsCard initialEmailNotifications={emailNotifications} /> },
    ...(agenda
      ? [
          {
            value: "agenda",
            label: "Agenda",
            items: [
              { value: "google", label: "Google Agenda", content: <GoogleConnectionCard status={agenda} /> },
              ...(agenda.connected
                ? [
                    {
                      value: "calendars",
                      label: "Minhas agendas",
                      content: (
                        <Suspense fallback={<FormSkeleton />}>
                          <MyCalendarsContent />
                        </Suspense>
                      ),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ]

  return <SectionTabs sections={sections} />
}

async function LoginsContent() {
  const { userId } = await getRequestContext()
  const logins = await loginHistoryService.recent(userId)
  return <SessionsCard logins={logins} />
}

async function MyCalendarsContent() {
  const { userId, organizationId } = await getRequestContext()
  let calendars: MyCalendarOption[]
  try {
    const session = await googleCalendarService.open(userId, organizationId)
    calendars = (await agendaService.listAllCalendars(session)).map((c) => ({ id: c.id, name: c.name, primary: c.primary, color: c.color }))
  } catch {
    // Expired grant or Google unavailable: the connection tab explains it.
    return <p className="text-sm text-muted-foreground">Não foi possível ler as agendas. Confira a conexão na aba Google Agenda.</p>
  }
  const selected = (await userCalendarService.list(userId, organizationId)).map((c) => c.calendarId)
  return <MyCalendarsCard options={calendars} selected={selected} />
}
