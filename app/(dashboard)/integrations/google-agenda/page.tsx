import { Suspense } from "react"
import { getGoogleAgendaSettings } from "@/actions/integrations/google-agenda"
import { FormSkeleton } from "@/components/shared/skeletons"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { PageHeader } from "@/components/shared/page-header"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"
import { GoogleAgendaSettingsForm } from "@/components/agenda/google-agenda-settings-form"

export default function GoogleAgendaSettingsPage() {
  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Google Agenda" description="Cliente OAuth usado para cada usuário conectar a própria agenda" />
      <Suspense fallback={<FormSkeleton />}>
        <SettingsContent />
      </Suspense>
    </div>
  )
}

async function SettingsContent() {
  const data = await getGoogleAgendaSettings().catch((error) => {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Google Agenda", error)
    return null
  })
  if (!data) return <MigrationPendingNotice feature="A integração com o Google Agenda" />
  return <GoogleAgendaSettingsForm initial={data.settings} redirectUri={data.redirectUri} />
}
