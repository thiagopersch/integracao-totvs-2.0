/**
 * Money rules of the financial dashboard — pure, so they are unit tested and shared by the service
 * and anything that previews them.
 *
 * Analyst hourly rates are what the analyst RECEIVES (gross, before their own tax), so for the
 * company the gross is the cost; the analyst's tax rate only splits that gross into tax and net.
 */

export type Month = { year: number; month: number };

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Splits what an analyst earned (gross) into the tax withheld and the net they take home. */
export function analystPay(gross: number, taxRatePercent: number | null | undefined) {
  const rate = Math.min(100, Math.max(0, taxRatePercent ?? 0));
  const tax = round2(gross * (rate / 100));
  return { gross: round2(gross), tax, net: round2(gross - tax) };
}

/** Revenue minus everything spent (analysts' gross cost + expenses). */
export function marginOf(revenue: number, cost: number, expenses: number): number {
  return round2(revenue - cost - expenses);
}

/**
 * Return on what was spent, in %: (revenue − cost − expenses) / (cost + expenses).
 * `null` when nothing was spent — there is no base to compare the result with.
 */
export function roiPercent(revenue: number, cost: number, expenses: number): number | null {
  const invested = cost + expenses;
  if (invested <= 0) return null;
  return round2(((revenue - invested) / invested) * 100);
}

/** Months a dashboard period covers: one month, a whole year, or the current month with no period. */
export function monthsOfPeriod(period: { year: number; month?: number } | null, now: Month): Month[] {
  if (!period) return [now];
  if (period.month) return [{ year: period.year, month: period.month }];
  return Array.from({ length: 12 }, (_, i) => ({ year: period.year, month: i + 1 }));
}

/** "2026-03" → "03/26": compact month label for chart axes. */
export function shortMonthLabel(key: string): string {
  const [year, month] = key.split("-");
  return `${month}/${year.slice(2)}`;
}
