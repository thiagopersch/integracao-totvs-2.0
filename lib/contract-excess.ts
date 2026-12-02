import { round2 } from "@/lib/contract-usage";

export type ContractExcessShare = { hoursWorked: number; excessHours: number };

/**
 * One contract, one month: each linked analyst's worked hours and their share of the contract's
 * excess (hours used beyond `contractedHours` + that month's extra hours), prorated by each
 * analyst's part of the hours worked. Pure, so the per-contract queries of the contracts listing
 * and the batched financial dashboard share the exact same rule.
 */
export function splitContractHours(input: {
  contractedHours: number;
  /** Extra hours bought for the month (sum). */
  extraHours: number;
  linkedAnalystIds: Iterable<string>;
  /** Worked minutes per analyst (any analyst; unlinked ones are ignored). */
  minutesByAnalyst: ReadonlyMap<string, number>;
}): Map<string, ContractExcessShare> {
  const linked = new Set(input.linkedAnalystIds);
  const hoursByAnalyst = new Map<string, number>();
  for (const [analystId, minutes] of input.minutesByAnalyst) {
    if (linked.has(analystId)) hoursByAnalyst.set(analystId, round2(minutes / 60));
  }

  const totalUsedHours = round2([...hoursByAnalyst.values()].reduce((sum, h) => sum + h, 0));
  const allowance = round2(input.contractedHours + round2(input.extraHours));
  const contractExcessHours = Math.max(0, round2(totalUsedHours - allowance));

  const result = new Map<string, ContractExcessShare>();
  for (const analystId of linked) {
    const hoursWorked = hoursByAnalyst.get(analystId) ?? 0;
    const excessHours = totalUsedHours > 0 ? round2(contractExcessHours * (hoursWorked / totalUsedHours)) : 0;
    result.set(analystId, { hoursWorked, excessHours });
  }
  return result;
}
