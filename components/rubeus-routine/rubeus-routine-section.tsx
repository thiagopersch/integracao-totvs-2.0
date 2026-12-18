import { getRubeusRoutine } from "@/actions/rubeus-routine"
import { RoutineScreen } from "@/components/rubeus-routine/routine-screen"
import { MigrationPendingNotice } from "@/components/shared/migration-pending-notice"
import { isMissingTableError, logMigrationPending } from "@/lib/prisma-errors"

/** Rotina de erros Rubeus, shown as a section of Administração › Gerais › Rubeus. */
export async function RubeusRoutineSection() {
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
