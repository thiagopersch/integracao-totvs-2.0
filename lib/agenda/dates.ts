/**
 * Date helpers for the Agenda. Client-safe. Two shapes travel around: a "day" (`yyyy-MM-dd`) for
 * all-day events and a "wall time" (`yyyy-MM-ddTHH:mm`) in the app time zone for timed ones —
 * independent of the browser's or the server's own time zone.
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { APP_TIME_ZONE } from "@/utils/format";

export const AGENDA_TIME_ZONE = APP_TIME_ZONE;
const DAY_MS = 86_400_000;

export const wallToDate = (wall: string): Date => fromZonedTime(wall, AGENDA_TIME_ZONE);

export const toWall = (date: Date | string): string => formatInTimeZone(date, AGENDA_TIME_ZONE, "yyyy-MM-dd'T'HH:mm");

export const toDay = (date: Date | string): string => formatInTimeZone(date, AGENDA_TIME_ZONE, "yyyy-MM-dd");

/** `HH:mm` in the app time zone. */
export const toTime = (date: Date | string): string => formatInTimeZone(date, AGENDA_TIME_ZONE, "HH:mm");

/** RFC 3339 with the app time zone offset. */
export const toRfc3339 = (date: Date): string => formatInTimeZone(date, AGENDA_TIME_ZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");

const dayToUtc = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, amount: number): string => new Date(dayToUtc(day) + amount * DAY_MS).toISOString().slice(0, 10);

export const diffDays = (from: string, to: string): number => Math.round((dayToUtc(to) - dayToUtc(from)) / DAY_MS);

/** 0 = Sunday. */
export const weekdayOf = (day: string): number => new Date(dayToUtc(day)).getUTCDay();

/** Sunday of the day's week. */
export const startOfWeek = (day: string): string => addDays(day, -weekdayOf(day));

export const minutesOfDay = (date: Date | string): number => {
  const [hours, minutes] = toTime(date).split(":").map(Number);
  return hours * 60 + minutes;
};

/** The instant a day starts in the app time zone. */
export const dayStart = (day: string): Date => wallToDate(`${day}T00:00`);

export function formatDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(new Date(`${day}T00:00:00Z`));
}
