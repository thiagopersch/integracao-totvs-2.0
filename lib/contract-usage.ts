import type { Period } from "@/lib/period";

/** Monthly consumption percentages that trigger a contract usage alert. Each threshold is notified
 *  only once per client per month (dedup in `contract_usage_alerts`). */
export const CONTRACT_ALERT_THRESHOLDS = [80, 85, 90, 95, 100] as const;

/** Minimum percentage for a contract to be shown as "em atenção" (dashboard / contracts table). */
export const CONTRACT_ATTENTION_PERCENT = CONTRACT_ALERT_THRESHOLDS[0];

export type UsageLevel = "ok" | "warning" | "critical" | "finished" | "exceeded";

export const USAGE_LEVEL_COLORS: Record<UsageLevel, string> = {
  ok: "#22c55e",
  warning: "#eab308",
  critical: "#f97316",
  finished: "#3b82f6",
  exceeded: "#ef4444",
};

export const USAGE_LEVEL_LABELS: Record<UsageLevel, string> = {
  ok: "Normal",
  warning: "Atenção",
  critical: "Crítico",
  finished: "Finalizado",
  exceeded: "Excedido",
};

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 1 decimal, never rounded onto 100%: 79,98h of 80h is 99,9% and 80,02h is 100,1%, so 100% means
 *  exactly the contracted hours. The epsilon absorbs float noise (57/100*100 = 56,999…). */
export function usagePercent(usedHours: number, contractedHours: number): number {
  if (contractedHours <= 0) return 0;
  const permille = (usedHours / contractedHours) * 1000;
  return (usedHours > contractedHours ? Math.ceil(permille - 1e-6) : Math.floor(permille + 1e-6)) / 10;
}

export function usageLevel(percent: number): UsageLevel {
  if (percent > 100) return "exceeded";
  if (percent === 100) return "finished";
  if (percent >= 90) return "critical";
  if (percent >= CONTRACT_ATTENTION_PERCENT) return "warning";
  return "ok";
}

/** Dashboard card tone: green below the attention threshold, yellow from 80% up to 90%, red from 90%. */
export type UsageTone = "ok" | "warning" | "danger";

export function usageTone(percent: number): UsageTone {
  if (percent >= 90) return "danger";
  if (percent >= CONTRACT_ATTENTION_PERCENT) return "warning";
  return "ok";
}

export const USAGE_TONE_CLASSES: Record<UsageTone, string> = {
  ok: "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950/30",
  warning: "border-yellow-300 bg-yellow-50 dark:border-yellow-700 dark:bg-yellow-950/30",
  danger: "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/30",
};

/** Every alert threshold reached by `percent` (inclusive), ascending. */
export function crossedThresholds(percent: number): number[] {
  return CONTRACT_ALERT_THRESHOLDS.filter((t) => percent >= t);
}

/** Thresholds reached by `percent` that weren't alerted yet. */
export function pendingThresholds(percent: number, alreadyAlerted: Iterable<number>): number[] {
  const done = new Set(alreadyAlerted);
  return crossedThresholds(percent).filter((t) => !done.has(t));
}

/** Bounds of a template's usage threshold (%) — above 100 covers "horas excedentes" warnings. */
export const TEMPLATE_THRESHOLD_MIN = 1;
export const TEMPLATE_THRESHOLD_MAX = 500;

/** Template thresholds cleaned up: integers within the bounds, unique, ascending. */
export function normalizeUsageThresholds(values: readonly number[]): number[] {
  const valid = values.filter((v) => Number.isInteger(v) && v >= TEMPLATE_THRESHOLD_MIN && v <= TEMPLATE_THRESHOLD_MAX);
  return [...new Set(valid)].sort((a, b) => a - b);
}

/**
 * What one template (with its own thresholds) owes the client at `percent`: the HIGHEST threshold
 * reached and not yet e-mailed is the one sent (`send`), and every reached one is recorded (`claim`)
 * so a jump from 70% to 92% with 80/90 sends the 90% e-mail once and never the 80% one afterwards.
 */
export function templateThresholdsDue(
  percent: number,
  thresholds: readonly number[],
  alreadySent: Iterable<number>
): { send: number | null; claim: number[] } {
  const done = new Set(alreadySent);
  const claim = normalizeUsageThresholds(thresholds).filter((t) => percent >= t && !done.has(t));
  return { send: claim.length ? claim[claim.length - 1] : null, claim };
}

/** Index of the template a manual resend should use: the one with the highest threshold already reached. */
export function bestTemplateForPercent(percent: number, templates: readonly { thresholds: readonly number[] }[]): number {
  let best = -1;
  let bestThreshold = -1;
  templates.forEach((template, index) => {
    for (const t of template.thresholds) {
      if (percent >= t && t > bestThreshold) {
        best = index;
        bestThreshold = t;
      }
    }
  });
  return best;
}

/** "2026-10" — the dedup key stored in `contract_usage_alerts.period`. */
export function periodKey(period: { year: number; month: number }): string {
  return `${period.year}-${String(period.month).padStart(2, "0")}`;
}

/** Every "YYYY-MM" key of the months touched by `[gte, lt)` (UTC) — e.g. a year → 12 keys. Used to
 *  pick the extra hours (ContractExtraHours.period) of a selected period. */
export function periodKeysInRange(range: { gte: Date; lt: Date }): string[] {
  const keys: string[] = [];
  let year = range.gte.getUTCFullYear();
  let month = range.gte.getUTCMonth() + 1;
  while (Date.UTC(year, month - 1, 1) < range.lt.getTime()) {
    keys.push(periodKey({ year, month }));
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return keys;
}

/** Month a `Demand.date` belongs to — demand dates are stored as UTC midnights (see lib/period.ts). */
export function monthOf(date: Date): { year: number; month: number } {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

/** Current calendar month (UTC, matching how demand dates are bucketed). */
export function currentMonth(now = new Date()): { year: number; month: number } {
  return monthOf(now);
}

/** Month to evaluate for a selected period: its own month, or the current month when the period
 *  is year-only / absent. */
export function monthForPeriod(period: Period | null, now = new Date()): { year: number; month: number } {
  if (period?.month) return { year: period.year, month: period.month };
  return currentMonth(now);
}

export function formatMonthLabel(period: { year: number; month: number }): string {
  const label = new Date(Date.UTC(period.year, period.month - 1, 1)).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return label.replace(" de ", "/");
}

/** Decimal hours as hours and minutes: 79.98 → "79h59", 80 → "80h", 0.75 → "45min", 0 → "0h". */
export function formatHours(hours: number): string {
  const total = Math.round(Math.abs(hours) * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const sign = hours < 0 && total > 0 ? "-" : "";
  if (h === 0) return m === 0 ? "0h" : `${sign}${m}min`;
  return `${sign}${h.toLocaleString("pt-BR")}h${m === 0 ? "" : String(m).padStart(2, "0")}`;
}

/**
 * Demand minutes split by status for the demands report: executed = COMPLETED, scheduled ("horas
 * programadas") = PENDING + IN_PROGRESS; CANCELLED only counts in `totalMinutes`, which (like the
 * report's historical `totalHours`) sums every demand.
 */
export function demandMinutesByStatus(demands: { durationMinutes: number; status?: string | null }[]): {
  executedMinutes: number;
  scheduledMinutes: number;
  totalMinutes: number;
} {
  let executedMinutes = 0;
  let scheduledMinutes = 0;
  let totalMinutes = 0;
  for (const d of demands) {
    totalMinutes += d.durationMinutes;
    if (d.status === "COMPLETED") executedMinutes += d.durationMinutes;
    else if (d.status === "PENDING" || d.status === "IN_PROGRESS") scheduledMinutes += d.durationMinutes;
  }
  return { executedMinutes, scheduledMinutes, totalMinutes };
}

/**
 * Minutes consumed per client in a month: every demand counts once; `projectMinutes` is the share of
 * those demands linked to a project (Gestão de Projetos), reported separately but never added again.
 */
export function sumMinutesByClient(
  demandRows: { clientId: string; minutes: number }[],
  projectDemandRows: { clientId: string; minutes: number }[],
): Map<string, { totalMinutes: number; projectMinutes: number }> {
  const result = new Map<string, { totalMinutes: number; projectMinutes: number }>();
  const entry = (clientId: string) => {
    const current = result.get(clientId) ?? { totalMinutes: 0, projectMinutes: 0 };
    result.set(clientId, current);
    return current;
  };
  for (const row of demandRows) entry(row.clientId).totalMinutes += row.minutes;
  for (const row of projectDemandRows) {
    const current = entry(row.clientId);
    current.projectMinutes = Math.min(current.totalMinutes || row.minutes, current.projectMinutes + row.minutes);
  }
  return result;
}

export const CONTRACT_TYPE_LABELS = { COMMIT: "Commit", CLOSED_SCOPE: "Escopo fechado" } as const;

/** A contract without a type (registered before the field existed) counts as COMMIT. */
export function isClosedScope(contract: { type?: string | null }): boolean {
  return contract.type === "CLOSED_SCOPE";
}

/**
 * "Escopo fechado": hours left when `monthKey` ("2026-10") begins — the scope hours plus the extra
 * hours of EARLIER months, minus what was consumed before the month. The month's own extra hours
 * are not included (callers add them, as they do for a monthly allowance).
 */
export function scopeBalanceBefore(input: {
  contracts: { contractedHours: number; extraHours: { period: string; hours: number }[] }[];
  monthKey: string;
  usedMinutesBefore: number;
}): number {
  const total = input.contracts.reduce(
    (sum, c) => sum + c.contractedHours + c.extraHours.reduce((s, e) => s + (e.period < input.monthKey ? e.hours : 0), 0),
    0,
  );
  return Math.max(0, round2(total - input.usedMinutesBefore / 60));
}

/** `ContractUsageAlert.period` of a closed scope: each threshold is alerted once per scope, not per month. */
export function scopeAlertPeriod(contractId: string): string {
  return `scope:${contractId}`;
}
