import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { expandRecurrence, parseYmd, toYmd } from "@/lib/demand-recurrence";
import { combineDateAndTime, demandIncludeRelations } from "@/services/demand.service";
import { partsOn, storedHours, type DemandHours } from "@/lib/demand-schedule";
import type { Prisma } from "@/generated/prisma/client";
import type { RecurrenceInput } from "@/schemas/demand.schema";

type DemandWithRelations = Prisma.DemandGetPayload<{ include: typeof demandIncludeRelations }>;
type Tx = Prisma.TransactionClient;

const DAY_MS = 86_400_000;

/** Dates of the rule starting at `startDate` (the demand's own date). */
export function occurrenceDates(startDate: string, recurrence: RecurrenceInput): string[] {
  return expandRecurrence({ ...recurrence, startDate: startDate.slice(0, 10) });
}

/**
 * Copies `source` (fields + analysts/requesters/departments/types/tags) to each date, in bulk —
 * a year of daily demands is a handful of queries, not hundreds of nested creates. `hours` are the
 * times typed by the user (the source itself may be only the first part of a month-crossing one).
 */
export async function insertOccurrences(tx: Tx, source: DemandWithRelations, recurrenceId: string, dates: string[], hours: DemandHours | null) {
  if (dates.length === 0) return [];
  type Times = { date: Date; startTime: Date | null; endTime: Date | null; durationMinutes: number };
  const schedules = dates.flatMap((date): Times[] =>
    hours
      ? partsOn(date, hours).map((part) => ({
          date: parseYmd(part.date),
          startTime: combineDateAndTime(part.date, part.startTime),
          endTime: combineDateAndTime(part.endDate, part.endTime),
          durationMinutes: part.minutes,
        }))
      : [{ date: parseYmd(date), startTime: null, endTime: null, durationMinutes: source.durationMinutes }],
  );
  const rows = schedules.map((schedule) => ({
    ...schedule,
    id: randomUUID(),
    organizationId: source.organizationId,
    recurrenceId,
    name: source.name,
    description: source.description,
    priority: source.priority,
    status: source.status,
    notes: source.notes,
    clientId: source.clientId,
    branchId: source.branchId,
    projectId: source.projectId,
    projectTaskId: source.projectTaskId,
  }));
  await tx.demand.createMany({ data: rows });

  const ids = rows.map((r) => r.id);
  const each = <T>(linkIds: string[], build: (demandId: string, linkId: string) => T) => ids.flatMap((demandId) => linkIds.map((linkId) => build(demandId, linkId)));
  const analystIds = source.demandAnalysts.map(({ analyst }) => analyst.id);
  const requesterIds = source.demandRequesters.map(({ requester }) => requester.id);
  const departmentIds = source.demandDepartments.map(({ department }) => department.id);
  const demandTypeIds = source.demandDemandTypes.map(({ demandType }) => demandType.id);
  const tagIds = source.demandTags.map(({ tag }) => tag.id);
  // Sequential: a transaction runs on a single connection.
  if (analystIds.length) await tx.demandAnalyst.createMany({ data: each(analystIds, (demandId, analystId) => ({ demandId, analystId })) });
  if (requesterIds.length) await tx.demandRequester.createMany({ data: each(requesterIds, (demandId, requesterId) => ({ demandId, requesterId })) });
  if (departmentIds.length) await tx.demandDepartment.createMany({ data: each(departmentIds, (demandId, departmentId) => ({ demandId, departmentId })) });
  if (demandTypeIds.length) await tx.demandDemandType.createMany({ data: each(demandTypeIds, (demandId, demandTypeId) => ({ demandId, demandTypeId })) });
  if (tagIds.length) await tx.demandTag.createMany({ data: each(tagIds, (demandId, tagId) => ({ demandId, tagId })) });
  return rows.map((r) => ({ id: r.id, clientId: r.clientId, date: r.date, projectId: r.projectId, projectTaskId: r.projectTaskId }));
}

export type GeneratedOccurrence = Awaited<ReturnType<typeof insertOccurrences>>[number];

export const demandRecurrenceService = {
  /**
   * Makes `source` the first occurrence of a new series and generates the other dates of the rule
   * (only the ones after the source's date). `nextPartId` is the second half of a source that
   * crosses the month: it belongs to the series too.
   */
  async startSeries(
    source: DemandWithRelations,
    recurrence: RecurrenceInput,
    hours: DemandHours | null = storedHours(source),
    nextPartId?: string,
  ): Promise<GeneratedOccurrence[]> {
    const startDate = toYmd(source.date);
    const dates = occurrenceDates(startDate, recurrence).filter((d) => d > startDate);
    return prisma.$transaction(
      async (tx) => {
        const series = await tx.demandRecurrence.create({
          data: {
            organizationId: source.organizationId,
            frequency: recurrence.frequency,
            weekdays: recurrence.frequency === "CUSTOM" ? recurrence.weekdays : [],
            startDate: source.date,
            endDate: parseYmd(recurrence.endDate),
          },
        });
        await tx.demand.update({ where: { id: source.id }, data: { recurrenceId: series.id } });
        if (nextPartId) await tx.demand.update({ where: { id: nextPartId }, data: { recurrenceId: series.id } });
        return insertOccurrences(tx, source, series.id, dates, hours);
      },
      { timeout: 30_000 },
    );
  },

  /** Active demands of the series dated after `after` (the "following" ones), other than `exceptId`. */
  async followingIds(recurrenceId: string, after: Date, organizationId: string, exceptId?: string) {
    const rows = await prisma.demand.findMany({
      where: { recurrenceId, organizationId, deletedAt: null, date: { gt: after }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  },

  /** Ends the series the day before `from` — used when "this and the following" are replaced/removed. */
  async endSeriesBefore(recurrenceId: string, from: Date) {
    const endDate = new Date(from.getTime() - DAY_MS);
    await prisma.demandRecurrence.update({ where: { id: recurrenceId }, data: { endDate } });
  },

  async detach(demandId: string) {
    await prisma.demand.update({ where: { id: demandId }, data: { recurrenceId: null } });
  },
};
