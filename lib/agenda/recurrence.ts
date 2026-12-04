/**
 * The RRULE subset the Agenda edits (daily/weekly/monthly/yearly, interval, weekdays, count or
 * until). Anything else is "custom": shown, and kept as it is unless the user replaces it.
 * Client-safe.
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { AGENDA_TIME_ZONE, addDays, diffDays, formatDay, startOfWeek, weekdayOf } from "@/lib/agenda/dates";
import type { GDateTime } from "@/lib/google-calendar/types";

export const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export type RecurrenceFreq = "none" | "daily" | "weekly" | "monthly" | "yearly" | "custom";

export type RecurrenceForm = {
  freq: RecurrenceFreq;
  interval: number;
  byDay: Weekday[];
  ends: "never" | "until" | "count";
  /** Last day (inclusive), `yyyy-MM-dd`. */
  until: string;
  count: number;
};

export const NO_RECURRENCE: RecurrenceForm = { freq: "none", interval: 1, byDay: [], ends: "never", until: "", count: 10 };

type RuleParts = Record<string, string>;

const SUPPORTED_PARTS = new Set(["FREQ", "INTERVAL", "BYDAY", "COUNT", "UNTIL", "WKST"]);
const FREQS = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];

const ruleLine = (lines: string[] | undefined) => lines?.find((line) => line.startsWith("RRULE:"));

export function ruleParts(lines: string[] | undefined): RuleParts | null {
  const line = ruleLine(lines);
  if (!line) return null;
  return Object.fromEntries(
    line
      .slice("RRULE:".length)
      .split(";")
      .filter(Boolean)
      .map((part) => part.split("=") as [string, string])
  );
}

const toLine = (parts: RuleParts) =>
  `RRULE:${Object.entries(parts)
    .map(([key, value]) => `${key}=${value}`)
    .join(";")}`;

/** `20261231T025959Z` or `20261231` → the local day the series ends on. */
function untilDay(until: string): string {
  const day = `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}`;
  if (until.length === 8) return day;
  const instant = new Date(`${day}T${until.slice(9, 11)}:${until.slice(11, 13)}:${until.slice(13, 15)}Z`);
  return formatInTimeZone(instant, AGENDA_TIME_ZONE, "yyyy-MM-dd");
}

export function parseRecurrence(lines: string[] | undefined): RecurrenceForm {
  const parts = ruleParts(lines);
  if (!parts) return { ...NO_RECURRENCE };
  const byDay = parts.BYDAY ? parts.BYDAY.split(",") : [];
  const custom =
    !FREQS.includes(parts.FREQ) ||
    Object.keys(parts).some((key) => !SUPPORTED_PARTS.has(key)) ||
    byDay.some((day) => !(WEEKDAYS as readonly string[]).includes(day)) ||
    (byDay.length > 0 && parts.FREQ !== "WEEKLY");
  return {
    freq: custom ? "custom" : (parts.FREQ.toLowerCase() as RecurrenceFreq),
    interval: Number(parts.INTERVAL ?? 1),
    byDay: custom ? [] : (byDay as Weekday[]),
    ends: parts.COUNT ? "count" : parts.UNTIL ? "until" : "never",
    until: parts.UNTIL ? untilDay(parts.UNTIL) : "",
    count: Number(parts.COUNT ?? NO_RECURRENCE.count),
  };
}

const compact = (day: string) => day.replace(/-/g, "");
const utcStamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** `recurrence` lines for a new rule; `undefined` for none or custom (nothing to write). */
export function buildRecurrence(form: RecurrenceForm, allDay: boolean, startDay: string): string[] | undefined {
  if (form.freq === "none" || form.freq === "custom") return undefined;
  const parts: RuleParts = { FREQ: form.freq.toUpperCase() };
  if (form.interval > 1) parts.INTERVAL = String(form.interval);
  if (form.freq === "weekly") parts.BYDAY = (form.byDay.length ? form.byDay : [WEEKDAYS[weekdayOf(startDay)]]).join(",");
  if (form.ends === "count") parts.COUNT = String(form.count);
  if (form.ends === "until" && form.until) {
    parts.UNTIL = allDay ? compact(form.until) : utcStamp(fromZonedTime(`${form.until}T23:59:59`, AGENDA_TIME_ZONE));
  }
  return [toLine(parts)];
}

export function sameRecurrence(a: RecurrenceForm, b: RecurrenceForm): boolean {
  if (a.freq !== b.freq) return false;
  if (a.freq === "none" || a.freq === "custom") return true;
  const days = (form: RecurrenceForm) => (form.freq === "weekly" ? [...form.byDay].sort().join() : "");
  return (
    a.interval === b.interval &&
    days(a) === days(b) &&
    a.ends === b.ends &&
    (a.ends !== "until" || a.until === b.until) &&
    (a.ends !== "count" || a.count === b.count)
  );
}

/** The series cut so it ends right before the occurrence that was originally at `originalStart`. */
export function endBefore(lines: string[], originalStart: GDateTime): string[] {
  const until = originalStart.date
    ? compact(addDays(originalStart.date, -1))
    : utcStamp(new Date(Date.parse(originalStart.dateTime!) - 1000));
  return lines.map((line) => {
    if (!line.startsWith("RRULE:")) return line;
    const parts = ruleParts([line])!;
    delete parts.COUNT;
    return toLine({ ...parts, UNTIL: until });
  });
}

/** The rule of the series that continues after `consumed` occurrences stayed in the old one. */
export function continuationRule(lines: string[], consumed: number): string[] {
  const parts = ruleParts(lines);
  if (!parts) return [];
  if (parts.COUNT) parts.COUNT = String(Math.max(1, Number(parts.COUNT) - consumed));
  return [toLine(parts)];
}

/** Moving a weekly series from Monday to Tuesday moves its weekdays too. */
export function shiftWeekdays(lines: string[], dayDelta: number): string[] {
  const shift = ((dayDelta % 7) + 7) % 7;
  if (!shift) return lines;
  return lines.map((line) => {
    const parts = ruleParts([line]);
    if (!parts?.BYDAY || parts.FREQ !== "WEEKLY") return line;
    const days = parts.BYDAY.split(",").map((day) => {
      const index = WEEKDAYS.indexOf(day as Weekday);
      return index < 0 ? day : WEEKDAYS[(index + shift) % 7];
    });
    return toLine({ ...parts, BYDAY: days.join(",") });
  });
}

function addMonths(day: string, months: number): string | null {
  const [year, month, date] = day.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, date));
  // The 31st does not exist in every month: RFC 5545 skips those.
  return target.getUTCDate() === date ? target.toISOString().slice(0, 10) : null;
}

/** Occurrence days of a series starting on `startDay`, up to `lastDay` (inclusive). */
export function occurrenceDays(lines: string[], startDay: string, lastDay: string, limit = 750): string[] {
  const parts = ruleParts(lines);
  if (!parts) return [startDay];
  const interval = Number(parts.INTERVAL ?? 1);
  const end = parts.UNTIL && untilDay(parts.UNTIL) < lastDay ? untilDay(parts.UNTIL) : lastDay;
  const max = Math.min(Number(parts.COUNT ?? limit), limit);
  const byDay = (parts.BYDAY?.split(",") ?? [WEEKDAYS[weekdayOf(startDay)]]).map((day) => WEEKDAYS.indexOf(day as Weekday));
  const days: string[] = [];
  for (let step = 0; days.length < max && step < limit * 2; step++) {
    let candidates: (string | null)[];
    let periodStart: string;
    if (parts.FREQ === "DAILY") {
      periodStart = addDays(startDay, step * interval);
      candidates = [periodStart];
    } else if (parts.FREQ === "WEEKLY") {
      periodStart = addDays(startOfWeek(startDay), step * interval * 7);
      candidates = [...byDay].sort().map((weekday) => addDays(periodStart, weekday));
    } else {
      const months = step * interval * (parts.FREQ === "YEARLY" ? 12 : 1);
      periodStart = addDays(startDay, Math.floor(months * 28));
      candidates = [addMonths(startDay, months)];
    }
    if (periodStart > end) break;
    for (const day of candidates) {
      if (day && diffDays(startDay, day) >= 0 && day <= end && days.length < max) days.push(day);
    }
  }
  return days;
}

const FREQ_LABEL: Record<string, [string, string]> = {
  daily: ["Todos os dias", "dias"],
  weekly: ["Toda semana", "semanas"],
  monthly: ["Todo mês", "meses"],
  yearly: ["Todo ano", "anos"],
};

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  SU: "Dom",
  MO: "Seg",
  TU: "Ter",
  WE: "Qua",
  TH: "Qui",
  FR: "Sex",
  SA: "Sáb",
};

export function describeRecurrence(form: RecurrenceForm): string {
  if (form.freq === "none") return "Não se repete";
  if (form.freq === "custom") return "Repetição personalizada";
  const [every, unit] = FREQ_LABEL[form.freq];
  let text = form.interval > 1 ? `A cada ${form.interval} ${unit}` : every;
  if (form.freq === "weekly" && form.byDay.length) text += ` (${form.byDay.map((day) => WEEKDAY_LABELS[day]).join(", ")})`;
  if (form.ends === "count") text += `, ${form.count} vezes`;
  if (form.ends === "until" && form.until) text += `, até ${formatDay(form.until, { dateStyle: "short" })}`;
  return text;
}
