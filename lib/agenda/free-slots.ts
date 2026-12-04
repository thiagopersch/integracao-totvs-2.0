/** Times when everyone is free, from the busy periods Google returns. Client-safe. */
import { addDays, dayStart, wallToDate, weekdayOf } from "@/lib/agenda/dates";
import type { BusyPeriod, FreeBusyCalendar } from "@/lib/google-calendar/types";

export type SlotSearch = {
  /** First and last day searched (`yyyy-MM-dd`). */
  from: string;
  to: string;
  durationMinutes: number;
  /** `HH:mm` bounds of the working day. */
  workStart: string;
  workEnd: string;
  weekends?: boolean;
  /** Nothing before this instant. */
  now?: Date;
  limit?: number;
};

export type Slot = { start: string; end: string };

const STEP_MINUTES = 30;

export function findFreeSlots(calendars: Record<string, FreeBusyCalendar>, search: SlotSearch): Slot[] {
  const busy = Object.values(calendars)
    .flatMap((calendar) => calendar.busy)
    .map((period: BusyPeriod) => [Date.parse(period.start), Date.parse(period.end)] as const)
    .sort((a, b) => a[0] - b[0]);
  const duration = search.durationMinutes * 60_000;
  const step = STEP_MINUTES * 60_000;
  const earliest = search.now?.getTime() ?? 0;
  const limit = search.limit ?? 20;
  const slots: Slot[] = [];

  for (let day = search.from; day <= search.to && slots.length < limit; day = addDays(day, 1)) {
    if (!search.weekends && [0, 6].includes(weekdayOf(day))) continue;
    const opens = wallToDate(`${day}T${search.workStart}`).getTime();
    const closes =
      search.workEnd === "24:00" ? dayStart(addDays(day, 1)).getTime() : wallToDate(`${day}T${search.workEnd}`).getTime();
    let start = opens;
    while (start + duration <= closes && slots.length < limit) {
      const end = start + duration;
      const clash = busy.find(([from, to]) => from < end && to > start);
      if (clash) {
        // Resume on the first step at or after the end of what was in the way.
        start = opens + Math.ceil((clash[1] - opens) / step) * step;
      } else if (start < earliest) {
        start += step;
      } else {
        slots.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString() });
        start = end;
      }
    }
  }
  return slots;
}

/** Calendars Google would not answer for: they must never be read as free. */
export const unknownCalendars = (calendars: Record<string, FreeBusyCalendar>): string[] =>
  Object.entries(calendars)
    .filter(([, calendar]) => calendar.error)
    .map(([email]) => email);
