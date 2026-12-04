/**
 * Bulk edit of demands: each list field is applied per demand as add / replace / remove, and the
 * times are completed from the demand itself so a partial change keeps the duration consistent.
 * Pure so the server action and the tests share the same rules.
 */
import { toYmd } from "@/lib/demand-recurrence";
import { addDays, endDayOffset, toTimeValue } from "@/lib/demand-schedule";

export type BulkListMode = "add" | "replace" | "remove";
export type BulkListChange = { mode: BulkListMode; ids: string[] };

/** The demand's list after the change; `undefined` change = keep it as-is. */
export function applyListChange(current: string[], change: BulkListChange | undefined): string[] {
  if (!change) return current;
  if (change.mode === "replace") return [...new Set(change.ids)];
  if (change.mode === "add") return [...new Set([...current, ...change.ids])];
  const removed = new Set(change.ids);
  return current.filter((id) => !removed.has(id));
}

/**
 * Date/time fields to send for one demand. Changing one time sends the other from the demand (so the
 * duration is recomputed); changing the date sends both times so they move to the new day. A demand
 * ending on the next day keeps doing so, unless both times were typed (then it is a same-day one).
 */
export function resolveBulkSchedule(
  existing: { date: Date; startTime: Date | null; endTime: Date | null },
  change: { date?: string; startTime?: string; endTime?: string },
): { date?: string; startTime?: string; endDate?: string; endTime?: string } {
  if (!change.date && !change.startTime && !change.endTime) return {};
  const date = change.date ?? toYmd(existing.date);
  const startTime = change.startTime ?? toTimeValue(existing.startTime);
  const endTime = change.endTime ?? toTimeValue(existing.endTime);
  const offset = change.startTime && change.endTime ? 0 : endDayOffset(existing.date, existing.endTime);
  return { date, startTime, endTime, ...(startTime && endTime ? { endDate: addDays(date, offset) } : {}) };
}
