import { Suspense } from "react"
import { AgendaClient } from "@/components/agenda/agenda-client"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { CONNECT_ERROR_MESSAGES } from "@/lib/google-calendar/oauth"
import { hasPermission } from "@/lib/permissions"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"
import { requirePermission } from "@/lib/rbac"
import { googleCalendarService } from "@/services/google-calendar.service"

type SearchParams = Promise<{ erro?: string; conectado?: string }>

export default function AgendaPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <AgendaContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function AgendaContent({ searchParams }: { searchParams: SearchParams }) {
  const [{ erro, conectado }, ctx] = await Promise.all([searchParams, requirePermission("agenda", "read")])
  const status = await googleCalendarService.getStatus(ctx.userId, ctx.organizationId).catch((error) => {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Agenda", error)
    return null
  })
  if (!status) return <MigrationPendingNotice feature="A Agenda" />

  return (
    <AgendaClient
      status={status}
      canConfigure={hasPermission(ctx.permissions, "google_agenda_settings", "manage")}
      // Only known codes become text: nothing from the URL is shown.
      connectError={erro && Object.hasOwn(CONNECT_ERROR_MESSAGES, erro) ? CONNECT_ERROR_MESSAGES[erro] : null}
      justConnected={conectado === "1"}
    />
  )
}
