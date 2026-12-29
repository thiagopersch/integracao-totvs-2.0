import { prisma } from "@/lib/prisma";
import { periodKey, round2, isClosedScope, monthOf, scopeBalanceBefore } from "@/lib/contract-usage";
import { periodToDateRange, type Period } from "@/lib/period";
import { isWholeYear, mergeAnalystMonths, usageMonths } from "@/lib/dashboard-year-usage";
import { mapWithConcurrency } from "@/lib/concurrency";
import { demandMinutesByAnalyst } from "@/services/demand-analyst-hours.service";
import { splitContractHours } from "@/lib/contract-excess";
import { addBranchUsage, type BranchUsage, type ClientBranchUsage } from "@/lib/client-branch-split";

type Month = { year: number; month: number };

type AnalystPhotoSource = { id: string; email: string | null; photo: string | null; user: { image: string | null } | null };

/**
 * The profile photo of the analyst's account, else the one saved on the analyst. No screen links an
 * analyst to a user, so without a link the account is the member of this organization with its e-mail.
 */
export async function analystPhotos(organizationId: string, analysts: AnalystPhotoSource[]) {
  const emails = analysts.flatMap((a) => (!a.user && a.email ? [a.email] : []));
  const users = emails.length
    ? await prisma.user.findMany({
        where: { email: { in: emails, mode: "insensitive" }, image: { not: null }, deletedAt: null, memberships: { some: { organizationId } } },
        select: { email: true, image: true },
      })
    : [];
  const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u.image]));
  return new Map(analysts.map((a) => [a.id, a.user?.image || byEmail.get(a.email?.toLowerCase() ?? "") || a.photo || null]));
}

export type AnalystContractBreakdown = {
  contractId: string;
  clientId: string;
  clientName: string;
  clientColor: string;
  /** This analyst's demand figures on the contract, per branch. */
  branches: BranchUsage[];
  hoursNormal: number;
  hoursExcess: number;
  valueNormal: number;
  valueExcess: number;
  valueTotal: number;
};

export type AnalystUsageRow = {
  analystId: string;
  analystName: string;
  analystColor: string;
  /** Profile photo of the analyst's user, or the one saved on the analyst. */
  analystImage: string | null;
  hourlyRate: number | null;
  excessHourlyRate: number | null;
  contracts: AnalystContractBreakdown[];
  totals: { hoursNormal: number; hoursExcess: number; valueNormal: number; valueExcess: number; valueTotal: number };
};

function emptyTotals() {
  return { hoursNormal: 0, hoursExcess: 0, valueNormal: 0, valueExcess: 0, valueTotal: 0 };
}

export type ContractAnalystExcess = { hoursWorked: number; excessHours: number };

/**
 * Per analyst linked to `contract`, their real worked hours in `range` and their share of the
 * contract's excess (used hours beyond `contractedHours` + that month's extra hours), prorated by
 * each analyst's participation in the contract's total worked hours. Reused by
 * `getMonthlyAnalystUsage` (billing based on real work) and by `contract.service.ts`'s contracts
 * listing (billing based on the contract's full contracted hours) — only the excess share differs
 * between those use cases, never how it's computed.
 */
export async function getContractAnalystExcess(
  organizationId: string,
  contract: {
    id: string;
    clientId: string;
    contractedHours: number;
    type?: string | null;
    startDate: Date;
    extraHours: { hours: number }[];
    contractAnalysts: { analystId: string }[];
    projects: { id: string }[];
  },
  range: { gte: Date; lt: Date }
): Promise<Map<string, ContractAnalystExcess>> {
  const projectIds = contract.projects.map((p) => p.id);
  const demandsIn = (date: { gte: Date; lt: Date }) =>
    demandMinutesByAnalyst({
      deletedAt: null,
      organizationId,
      date,
      OR: [{ clientId: contract.clientId, projectId: null }, ...(projectIds.length ? [{ projectId: { in: projectIds } }] : [])],
    });
  const minutesPerAnalyst = await demandsIn(range);

  // A closed scope has no monthly allowance: the month can use what earlier months left of it.
  let allowance = contract.contractedHours;
  if (isClosedScope(contract)) {
    const linked = new Set(contract.contractAnalysts.map((ca) => ca.analystId));
    const [before, extras] = await Promise.all([
      contract.startDate < range.gte ? demandsIn({ gte: contract.startDate, lt: range.gte }) : [],
      prisma.contractExtraHours.findMany({ where: { contractId: contract.id }, select: { period: true, hours: true } }),
    ]);
    allowance = scopeBalanceBefore({
      contracts: [{ contractedHours: contract.contractedHours, extraHours: extras }],
      monthKey: periodKey(monthOf(range.gte)),
      usedMinutesBefore: before.reduce((sum, m) => sum + (linked.has(m.analystId) ? m.minutes : 0), 0),
    });
  }

  // Rows are per (analyst, client): sum them, an analyst can appear once per client.
  const minutesByAnalyst = new Map<string, number>();
  for (const m of minutesPerAnalyst) minutesByAnalyst.set(m.analystId, (minutesByAnalyst.get(m.analystId) ?? 0) + m.minutes);

  return splitContractHours({
    contractedHours: allowance,
    extraHours: contract.extraHours.reduce((sum, e) => sum + e.hours, 0),
    linkedAnalystIds: contract.contractAnalysts.map((ca) => ca.analystId),
    minutesByAnalyst,
  });
}

/**
 * Per analyst, per contract, monthly hours/value breakdown: each analyst's "horas normais" are
 * their own demand hours on that contract, up to the contract's monthly allowance; hours beyond the
 * allowance ("horas excedentes") are the contract's total excess, rated proportionally to each
 * analyst's share of the contract's hours that month, and priced at THAT analyst's own
 * `excessHourlyRate` (never a single contract-wide rate). Rates are always read live from the
 * analyst's current record — never snapshotted on the contract.
 *
 * Known limitation (shared with `contract-usage.service.ts`'s per-client usage): if a client has
 * two contracts in force in the same month, an "avulsa" demand (no project) of that client is
 * counted against each of them independently, since such a demand has no contract FK. Rare in
 * practice — a client normally has a single active contract at a time.
 */
async function getMonthlyAnalystUsage(organizationId: string, allowedClientIds: string[], month: Month): Promise<AnalystUsageRow[]> {
  const range = periodToDateRange(month)!;

  const contracts = await prisma.clientContract.findMany({
    where: {
      clientId: { in: allowedClientIds },
      // Dashboard KPI: only ACTIVE contracts count.
      status: "ACTIVE",
      startDate: { lt: range.lt },
      OR: [{ endDate: null }, { endDate: { gte: range.gte } }],
      client: { organizationId, deletedAt: null },
      contractAnalysts: { some: {} },
    },
    select: {
      id: true,
      clientId: true,
      contractedHours: true,
      type: true,
      startDate: true,
      client: { select: { name: true, color: true } },
      extraHours: { where: { period: periodKey(month) }, select: { hours: true } },
      contractAnalysts: { select: { analystId: true } },
      projects: { select: { id: true } },
    },
  });
  if (contracts.length === 0) return [];

  const allAnalystIds = [...new Set(contracts.flatMap((c) => c.contractAnalysts.map((ca) => ca.analystId)))];
  const analysts = await prisma.analyst.findMany({
    where: { id: { in: allAnalystIds } },
    select: { id: true, name: true, email: true, color: true, hourlyRate: true, excessHourlyRate: true, photo: true, user: { select: { image: true } } },
  });
  const analystById = new Map(analysts.map((a) => [a.id, a]));
  const photos = await analystPhotos(organizationId, analysts);

  const byAnalyst = new Map<string, AnalystUsageRow>();

  for (const contract of contracts) {
    const excessByAnalyst = await getContractAnalystExcess(organizationId, contract, range);
    const linkedIds = new Set(contract.contractAnalysts.map((ca) => ca.analystId));
    const projectIds = contract.projects.map((p) => p.id);
    // Same demands as the hours above, keyed by analyst, to show which branch they were for.
    const links = await prisma.demandAnalyst.findMany({
      where: {
        analystId: { in: [...linkedIds] },
        demand: {
          deletedAt: null,
          organizationId,
          date: range,
          OR: [{ clientId: contract.clientId, projectId: null }, ...(projectIds.length ? [{ projectId: { in: projectIds } }] : [])],
        },
      },
      select: { analystId: true, demand: { select: { branchId: true, durationMinutes: true } } },
    });
    const branchesByAnalyst: ClientBranchUsage = {};
    for (const link of links) addBranchUsage(branchesByAnalyst, link.analystId, link.demand.branchId, link.demand.durationMinutes);

    for (const analystId of linkedIds) {
      const { hoursWorked: analystHours, excessHours } = excessByAnalyst.get(analystId) ?? { hoursWorked: 0, excessHours: 0 };
      const normalHours = round2(analystHours - excessHours);

      const analyst = analystById.get(analystId);
      const valueNormal = round2(normalHours * (analyst?.hourlyRate ?? 0));
      const valueExcess = round2(excessHours * (analyst?.excessHourlyRate ?? 0));

      const breakdown: AnalystContractBreakdown = {
        contractId: contract.id,
        clientId: contract.clientId,
        clientName: contract.client.name,
        clientColor: contract.client.color,
        branches: branchesByAnalyst[analystId] ?? [],
        hoursNormal: normalHours,
        hoursExcess: excessHours,
        valueNormal,
        valueExcess,
        valueTotal: round2(valueNormal + valueExcess),
      };

      const row =
        byAnalyst.get(analystId) ??
        ({
          analystId,
          analystName: analyst?.name ?? "Analista",
          analystColor: analyst?.color ?? "#6366f1",
          analystImage: photos.get(analystId) ?? null,
          hourlyRate: analyst?.hourlyRate ?? null,
          excessHourlyRate: analyst?.excessHourlyRate ?? null,
          contracts: [],
          totals: emptyTotals(),
        } satisfies AnalystUsageRow);

      row.contracts.push(breakdown);
      row.totals.hoursNormal = round2(row.totals.hoursNormal + breakdown.hoursNormal);
      row.totals.hoursExcess = round2(row.totals.hoursExcess + breakdown.hoursExcess);
      row.totals.valueNormal = round2(row.totals.valueNormal + breakdown.valueNormal);
      row.totals.valueExcess = round2(row.totals.valueExcess + breakdown.valueExcess);
      row.totals.valueTotal = round2(row.totals.valueTotal + breakdown.valueTotal);
      byAnalyst.set(analystId, row);
    }
  }

  return [...byAnalyst.values()].sort((a, b) => a.analystName.localeCompare(b.analystName, "pt-BR"));
}

/** Analyst figures of the selected (or current) month, or summed over the selected year. */
async function getAnalystUsage(organizationId: string, allowedClientIds: string[], period: Period | null): Promise<AnalystUsageRow[]> {
  const perMonth = await mapWithConcurrency(usageMonths(period), 3, (month) => getMonthlyAnalystUsage(organizationId, allowedClientIds, month));
  return isWholeYear(period) ? mergeAnalystMonths(perMonth) : perMonth[0];
}

export const analystDashboardService = { getAnalystUsage };
