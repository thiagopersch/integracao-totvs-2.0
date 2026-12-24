import { addBranchUsage, type ClientBranchUsage } from "@/lib/client-branch-split";
import { prisma } from "@/lib/prisma";
import { periodKey, isClosedScope, scopeBalanceBefore } from "@/lib/contract-usage";
import { periodToDateRange } from "@/lib/period";
import { analystPay, marginOf, round2, roiPercent, shortMonthLabel, type Month } from "@/lib/finance";
import { splitContractHours } from "@/lib/contract-excess";

export type FinanceKpis = {
  revenue: number;
  cost: number;
  expenses: number;
  margin: number;
  roi: number | null;
  /** What analysts take home after their own tax. */
  netToAnalysts: number;
  /** Tax withheld from analysts. */
  taxTotal: number;
  /** False while no contract has a monthly value: revenue, margin and ROI are then not meaningful. */
  hasRevenue: boolean;
  /** Clients with cost or expenses but no registered revenue (they pull the margin down). */
  clientsWithoutRevenue: number;
};

export type FinanceMonthRow = { key: string; label: string; revenue: number; cost: number; expenses: number; margin: number; tax: number; net: number };
export type FinanceAnalystRow = {
  analystId: string;
  name: string;
  color: string;
  taxRate: number | null;
  hoursNormal: number;
  hoursExcess: number;
  gross: number;
  tax: number;
  net: number;
};
export type FinanceAnalystClientRow = {
  analystId: string;
  analystName: string;
  clientId: string;
  clientName: string;
  clientColor: string;
  hours: number;
  gross: number;
  tax: number;
  net: number;
};
export type FinanceClientRow = {
  clientId: string;
  name: string;
  color: string;
  revenue: number;
  cost: number;
  expenses: number;
  margin: number;
  /** `null` also when the client has no registered revenue: -100% would say nothing. */
  roi: number | null;
};

export type FinanceInsights = {
  months: string[];
  kpis: FinanceKpis;
  monthly: FinanceMonthRow[];
  analysts: FinanceAnalystRow[];
  analystClients: FinanceAnalystClientRow[];
  clients: FinanceClientRow[];
  expensesByCategory: { name: string; value: number }[];
  /** Analyst hours per branch: by client id, and by `analystId|clientId`. */
  clientBranches: ClientBranchUsage;
  pairBranches: ClientBranchUsage;
};

export const dashboardFinanceService = {
  async getInsights(
    organizationId: string,
    allowedClientIds: string[],
    months: Month[],
    /** `false` on a single client's view: company-wide expenses (no client) are not that client's cost. */
    { includeCompanyExpenses = true, activeContractsOnly = false }: {
      includeCompanyExpenses?: boolean;
      /** Main dashboard: only ACTIVE contracts count (a client's own view keeps every contract in force). */
      activeContractsOnly?: boolean;
    } = {}
  ): Promise<FinanceInsights> {
    const keys = months.map(periodKey);
    const first = periodToDateRange(months[0])!;
    const last = periodToDateRange(months[months.length - 1])!;
    const whole = { gte: first.gte, lt: last.lt };

    // Everything for the whole period in a handful of queries (a year used to cost ~12 × contracts queries).
    const [contracts, expenses, clients] = await Promise.all([
      prisma.clientContract.findMany({
        where: {
          clientId: { in: allowedClientIds },
          status: activeContractsOnly ? "ACTIVE" : { notIn: ["CANCELLED", "SUSPENDED"] },
          startDate: { lt: whole.lt },
          OR: [{ endDate: null }, { endDate: { gte: whole.gte } }],
          client: { organizationId, deletedAt: null },
        },
        select: {
          id: true,
          clientId: true,
          contractedHours: true,
          monthlyValue: true,
          type: true,
          startDate: true,
          endDate: true,
          // Every month: a closed scope's balance depends on the extra hours of earlier ones.
          extraHours: { select: { period: true, hours: true } },
          contractAnalysts: { select: { analystId: true } },
          projects: { select: { id: true } },
        },
      }),
      prisma.expense.findMany({
        where: {
          organizationId,
          deletedAt: null,
          period: { in: keys },
          // Refused expenses don't count. Written with OR: `not` alone would also drop the nulls.
          AND: { OR: [{ approval: null }, { approval: { not: "REJECTED" } }] },
          OR: [...(includeCompanyExpenses ? [{ clientId: null }] : []), { clientId: { in: allowedClientIds } }],
        },
        select: { category: true, amount: true, clientId: true, period: true },
      }),
      prisma.client.findMany({
        where: { organizationId, deletedAt: null, id: { in: allowedClientIds } },
        select: { id: true, name: true, color: true },
      }),
    ]);

    const withAnalysts = contracts.filter((c) => c.contractAnalysts.length > 0);
    const analystIds = [...new Set(withAnalysts.flatMap((c) => c.contractAnalysts.map((ca) => ca.analystId)))];
    const contractClientIds = [...new Set(withAnalysts.map((c) => c.clientId))];
    const projectIds = [...new Set(withAnalysts.flatMap((c) => c.projects.map((p) => p.id)))];

    // Closed scopes need the hours consumed before the period too, back to when they started.
    const since = new Date(Math.min(whole.gte.getTime(), ...withAnalysts.filter(isClosedScope).map((c) => c.startDate.getTime())));

    const [analystRows, demandLinks] = await Promise.all([
      analystIds.length
        ? prisma.analyst.findMany({ where: { id: { in: analystIds } }, select: { id: true, name: true, color: true, hourlyRate: true, excessHourlyRate: true, taxRate: true } })
        : [],
      analystIds.length
        ? prisma.demandAnalyst.findMany({
            where: {
              analystId: { in: analystIds },
              demand: {
                deletedAt: null,
                organizationId,
                date: { gte: since, lt: whole.lt },
                OR: [{ clientId: { in: contractClientIds }, projectId: null }, ...(projectIds.length ? [{ projectId: { in: projectIds } }] : [])],
              },
            },
            select: { analystId: true, demand: { select: { clientId: true, projectId: true, branchId: true, durationMinutes: true, date: true } } },
          })
        : [],
    ]);
    const analystById = new Map(analystRows.map((a) => [a.id, a]));
    const clientById = new Map(clients.map((c) => [c.id, c]));

    // Worked minutes per (month, client|project, analyst): looked up per contract below.
    const minutesBy = new Map<string, Map<string, number>>();
    const bucket = (key: string) => {
      let m = minutesBy.get(key);
      if (!m) minutesBy.set(key, (m = new Map()));
      return m;
    };
    // The same hours split by branch (money is never split).
    const branchesBy = new Map<string, { analystId: string; branchId: string | null; minutes: number }[]>();
    const clientBranches: ClientBranchUsage = {};
    const pairBranches: ClientBranchUsage = {};
    for (const link of demandLinks) {
      const d = link.demand;
      const month = periodKey({ year: d.date.getUTCFullYear(), month: d.date.getUTCMonth() + 1 });
      const scope = d.projectId ? `p:${d.projectId}` : `c:${d.clientId}`;
      const m = bucket(`${month}|${scope}`);
      m.set(link.analystId, (m.get(link.analystId) ?? 0) + d.durationMinutes);
      const rows = branchesBy.get(`${month}|${scope}`) ?? [];
      rows.push({ analystId: link.analystId, branchId: d.branchId, minutes: d.durationMinutes });
      branchesBy.set(`${month}|${scope}`, rows);
    }

    const monthly = new Map<string, FinanceMonthRow>(
      months.map((m) => [periodKey(m), { key: periodKey(m), label: shortMonthLabel(periodKey(m)), revenue: 0, cost: 0, expenses: 0, margin: 0, tax: 0, net: 0 }])
    );
    const analysts = new Map<string, FinanceAnalystRow>();
    const analystClients = new Map<string, FinanceAnalystClientRow>();
    const clientRows = new Map<string, FinanceClientRow>();
    const clientRow = (clientId: string): FinanceClientRow | null => {
      const client = clientById.get(clientId);
      if (!client) return null;
      let row = clientRows.get(clientId);
      if (!row) {
        row = { clientId, name: client.name, color: client.color, revenue: 0, cost: 0, expenses: 0, margin: 0, roi: null };
        clientRows.set(clientId, row);
      }
      return row;
    };

    for (const m of months) {
      const key = periodKey(m);
      const range = periodToDateRange(m)!;
      const month = monthly.get(key)!;

      for (const contract of contracts) {
        const inForce = contract.startDate < range.lt && (!contract.endDate || contract.endDate >= range.gte);
        if (!inForce) continue;

        if (contract.monthlyValue != null) {
          month.revenue += contract.monthlyValue;
          const row = clientRow(contract.clientId);
          if (row) row.revenue += contract.monthlyValue;
        }
        if (contract.contractAnalysts.length === 0) continue;

        // The contract's demands: its client's loose ones (no project) plus those of its projects.
        const minutes = new Map<string, number>();
        const scopes = [`c:${contract.clientId}`, ...contract.projects.map((p) => `p:${p.id}`)];
        for (const scope of scopes) {
          for (const [analystId, mins] of minutesBy.get(`${key}|${scope}`) ?? []) minutes.set(analystId, (minutes.get(analystId) ?? 0) + mins);
        }
        let allowance = contract.contractedHours;
        if (isClosedScope(contract)) {
          const linked = new Set(contract.contractAnalysts.map((ca) => ca.analystId));
          const projects = new Set(contract.projects.map((p) => p.id));
          const usedMinutesBefore = demandLinks.reduce((sum, { analystId, demand: d }) => {
            const counts =
              linked.has(analystId) &&
              d.date >= contract.startDate &&
              d.date < range.gte &&
              (d.projectId ? projects.has(d.projectId) : d.clientId === contract.clientId);
            return counts ? sum + d.durationMinutes : sum;
          }, 0);
          allowance = scopeBalanceBefore({ contracts: [contract], monthKey: key, usedMinutesBefore });
        }
        const shares = splitContractHours({
          contractedHours: allowance,
          extraHours: contract.extraHours.filter((e) => e.period === key).reduce((sum, e) => sum + e.hours, 0),
          linkedAnalystIds: contract.contractAnalysts.map((ca) => ca.analystId),
          minutesByAnalyst: minutes,
        });
        const client = clientById.get(contract.clientId);
        for (const scope of scopes) {
          for (const row of branchesBy.get(`${key}|${scope}`) ?? []) {
            if (!shares.has(row.analystId)) continue;
            addBranchUsage(clientBranches, contract.clientId, row.branchId, row.minutes);
            addBranchUsage(pairBranches, `${row.analystId}|${contract.clientId}`, row.branchId, row.minutes);
          }
        }

        for (const [analystId, share] of shares) {
          const analyst = analystById.get(analystId);
          const normalHours = round2(share.hoursWorked - share.excessHours);
          const gross = round2(normalHours * (analyst?.hourlyRate ?? 0) + share.excessHours * (analyst?.excessHourlyRate ?? 0));
          const pay = analystPay(gross, analyst?.taxRate);
          month.cost += pay.gross;
          month.tax += pay.tax;
          month.net += pay.net;

          const a =
            analysts.get(analystId) ??
            ({ analystId, name: analyst?.name ?? "Analista", color: analyst?.color ?? "#6366f1", taxRate: analyst?.taxRate ?? null, hoursNormal: 0, hoursExcess: 0, gross: 0, tax: 0, net: 0 } satisfies FinanceAnalystRow);
          a.hoursNormal += normalHours;
          a.hoursExcess += share.excessHours;
          a.gross += pay.gross;
          a.tax += pay.tax;
          a.net += pay.net;
          analysts.set(analystId, a);

          const pairKey = `${analystId}|${contract.clientId}`;
          const pair =
            analystClients.get(pairKey) ??
            ({ analystId, analystName: analyst?.name ?? "Analista", clientId: contract.clientId, clientName: client?.name ?? "—", clientColor: client?.color ?? "#6b7280", hours: 0, gross: 0, tax: 0, net: 0 } satisfies FinanceAnalystClientRow);
          pair.hours += share.hoursWorked;
          pair.gross += pay.gross;
          pair.tax += pay.tax;
          pair.net += pay.net;
          analystClients.set(pairKey, pair);

          const row = clientRow(contract.clientId);
          if (row) row.cost += pay.gross;
        }
      }
    }

    const byCategory = new Map<string, number>();
    for (const e of expenses) {
      const month = monthly.get(e.period);
      if (month) month.expenses += e.amount;
      byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
      if (e.clientId) {
        const row = clientRow(e.clientId);
        if (row) row.expenses += e.amount;
      }
    }

    const monthlyRows = [...monthly.values()].map((m) => ({
      ...m,
      revenue: round2(m.revenue),
      cost: round2(m.cost),
      expenses: round2(m.expenses),
      tax: round2(m.tax),
      net: round2(m.net),
      margin: marginOf(m.revenue, m.cost, m.expenses),
    }));
    const sum = (pick: (m: FinanceMonthRow) => number) => round2(monthlyRows.reduce((acc, m) => acc + pick(m), 0));
    const revenue = sum((m) => m.revenue);
    const cost = sum((m) => m.cost);
    const expensesTotal = sum((m) => m.expenses);

    return {
      months: keys,
      clientBranches,
      pairBranches,
      kpis: {
        revenue,
        cost,
        expenses: expensesTotal,
        margin: marginOf(revenue, cost, expensesTotal),
        roi: revenue > 0 ? roiPercent(revenue, cost, expensesTotal) : null,
        netToAnalysts: sum((m) => m.net),
        taxTotal: sum((m) => m.tax),
        hasRevenue: revenue > 0,
        clientsWithoutRevenue: [...clientRows.values()].filter((c) => c.revenue <= 0 && c.cost + c.expenses > 0).length,
      },
      monthly: monthlyRows,
      analysts: [...analysts.values()]
        .map((a) => ({ ...a, hoursNormal: round2(a.hoursNormal), hoursExcess: round2(a.hoursExcess), gross: round2(a.gross), tax: round2(a.tax), net: round2(a.net) }))
        .sort((a, b) => b.gross - a.gross),
      analystClients: [...analystClients.values()]
        .map((p) => ({ ...p, hours: round2(p.hours), gross: round2(p.gross), tax: round2(p.tax), net: round2(p.net) }))
        .sort((a, b) => b.gross - a.gross),
      clients: [...clientRows.values()]
        .map((c) => ({
          ...c,
          revenue: round2(c.revenue),
          cost: round2(c.cost),
          expenses: round2(c.expenses),
          margin: marginOf(c.revenue, c.cost, c.expenses),
          roi: c.revenue > 0 ? roiPercent(c.revenue, c.cost, c.expenses) : null,
        }))
        .sort((a, b) => b.margin - a.margin),
      expensesByCategory: [...byCategory.entries()].map(([name, value]) => ({ name, value: round2(value) })).sort((a, b) => b.value - a.value),
    };
  },
};
