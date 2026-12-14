import type { Prisma } from "@/generated/prisma/client"
import type { demandIncludeRelations } from "@/services/demand.service"
import { toYmd } from "@/lib/demand-recurrence"
import { toTimeValue } from "@/lib/demand-schedule"

type DemandWithRelations = Prisma.DemandGetPayload<{ include: typeof demandIncludeRelations }>

/**
 * A demand as the mobile app reads it: flat lists instead of join rows, and the date/times in the
 * same "YYYY-MM-DD" / "HH:mm" UTC wall-clock values the web form edits (lib/demand-schedule.ts).
 */
export function serializeDemand(demand: DemandWithRelations) {
  const date = toYmd(demand.date)
  const endDate = demand.endTime ? toYmd(demand.endTime) : date
  return {
    id: demand.id,
    name: demand.name,
    description: demand.description,
    notes: demand.notes,
    date,
    endDate: endDate !== date ? endDate : null,
    startTime: toTimeValue(demand.startTime) ?? null,
    endTime: toTimeValue(demand.endTime) ?? null,
    durationMinutes: demand.durationMinutes,
    priority: demand.priority,
    status: demand.status,
    client: demand.client,
    branch: demand.branch,
    analysts: demand.demandAnalysts.map(({ analyst }) => ({
      id: analyst.id,
      name: analyst.name,
      color: analyst.color,
    })),
    requesters: demand.demandRequesters.map(({ requester }) => requester),
    departments: demand.demandDepartments.map(({ department }) => department),
    demandTypes: demand.demandDemandTypes.map(({ demandType }) => demandType),
    tags: demand.demandTags.map(({ tag }) => ({ id: tag.id, name: tag.name, color: tag.color })),
    project: demand.project,
    projectTask: demand.projectTask,
    recurrence: demand.recurrence
      ? {
          id: demand.recurrence.id,
          frequency: demand.recurrence.frequency,
          weekdays: demand.recurrence.weekdays,
          startDate: toYmd(demand.recurrence.startDate),
          endDate: toYmd(demand.recurrence.endDate),
        }
      : null,
    createdAt: demand.createdAt,
    updatedAt: demand.updatedAt,
  }
}

/** Fields of the demand form, as the app sends them (JSON) — converted to the actions' FormData. */
export function demandFormFields(body: Record<string, unknown>) {
  const str = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : undefined)
  const list = (key: string) =>
    Array.isArray(body[key]) ? (body[key] as unknown[]).filter((v): v is string => typeof v === "string") : undefined
  const recurrence =
    body.recurrence && typeof body.recurrence === "object" ? (body.recurrence as Record<string, unknown>) : undefined
  return {
    name: str("name"),
    description: str("description"),
    date: str("date"),
    startTime: str("startTime"),
    endDate: str("endDate"),
    endTime: str("endTime"),
    priority: str("priority"),
    status: str("status"),
    notes: str("notes"),
    analystIds: list("analystIds"),
    clientId: str("clientId"),
    // "" = no filial; absent (older app) = keep the saved one.
    branchId: str("branchId"),
    requesterIds: list("requesterIds"),
    departmentIds: list("departmentIds"),
    demandTypeIds: list("demandTypeIds"),
    tagIds: list("tagIds") ?? [],
    // "" = no project/task (clears it on update).
    projectId: str("projectId") ?? "",
    projectTaskId: str("projectTaskId") ?? "",
    recurrence,
    confirmExceed: body.confirmExceed === true,
    seriesScope: str("seriesScope"),
  }
}
