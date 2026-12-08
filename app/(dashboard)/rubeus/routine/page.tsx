import { Suspense } from "react"
import { getRubeusRoutine } from "@/actions/rubeus-routine"
import { RoutineScreen } from "@/components/rubeus-routine/routine-screen"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

export default function RubeusRoutinePage() {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<TableSkeleton />}>
        <RubeusRoutineContent />
      </Suspense>
    </div>
  )
}

async function RubeusRoutineContent() {
  let data: Awaited<ReturnType<typeof getRubeusRoutine>>
  try {
    data = await getRubeusRoutine()
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    logMigrationPending("Rotina de erros Rubeus", error)
    return <MigrationPendingNotice feature="A rotina de erros Rubeus" />
  }
  return <RoutineScreen data={data} />
}
