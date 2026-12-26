import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ERROR_KIND_LABELS, type ErrorKind } from "@/lib/error-kind";
import { WS_NAME_LABELS } from "@/lib/ws-names";
import { APP_TIME_ZONE } from "@/utils/format";
import { dayLabel, fillDays, type InstantRange } from "@/lib/app-time";
import { classifyErrorMessage } from "@/lib/error-kind";
import { successRate } from "@/lib/rate";

type Range = InstantRange;
type Num = number | bigint | string | null;

const n = (value: Num | undefined) => (value == null ? 0 : Number(value));
const TZ = Prisma.raw(`'${APP_TIME_ZONE}'`);
/** `created_at` columns are timestamp (UTC, no zone): shift to the app's zone before bucketing. */
const local = (column: string) => Prisma.raw(`(${column} AT TIME ZONE 'UTC') AT TIME ZONE ${TZ.sql}`);

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const BACKUP_STATUS_LABELS: Record<string, string> = { DONE: "Concluído", ERROR: "Erro", RUNNING: "Em execução" };
const JOB_STATUS_LABELS: Record<string, string> = { DONE: "Concluído", FAILED: "Falhou", RUNNING: "Em execução", QUEUED: "Na fila" };
const EMAIL_STATUS_LABELS: Record<string, string> = { SENT: "Enviado", FAILED: "Falhou", SKIPPED: "Ignorado" };
const FICHA_STATUS_LABELS: Record<string, string> = { DONE: "Concluído", ERROR: "Erro", PARTIAL: "Parcial", RUNNING: "Em execução" };
const RUBEUS_TOOL_LABELS: Record<string, string> = {
  DOCS: "Documentação",
  SQL_DOCS: "Documentação SQL",
  LOGIC_DOCS: "Trilhas de lógica",
  COMPARE: "Comparar processos",
  FIELD_SEARCH: "Buscar elementos",
  LOG_ANALYSIS: "Análise de logs",
  FORM_TESTS: "Testes automatizados",
};
const API_INTEGRATION_LABELS: Record<string, string> = {
  RUBEUS: "Rubeus",
  PS_DOCS: "Rubeus (PS)",
  TPI: "TPI",
  TPC: "TPC",
  CIELO: "Cielo",
  AI: "IA",
  SMTP: "E-mail (SMTP)",
  GOOGLE_SHEETS: "Google Sheets",
};

export type DayOkFail = { day: string; ok: number; fail: number };
/** `null` on a day without measurements, so the line breaks there instead of inventing a value. */
export type DayLatency = { day: string; avg: number | null; p95: number | null };
export type Named = { name: string; value: number };
export type NamedColored = Named & { color: string };

export type TotvsInsights = {
  kpis: SoapSummary;
  /** The slowest calls of the range, so an outlier can be opened instead of only moving the average. */
  slowest: { id: string; createdAt: string; clientId: string; client: string; color: string; service: string; method: string; durationMs: number; error: string | null }[];
  daily: DayOkFail[];
  latency: DayLatency[];
  byClient: (NamedColored & { clientId: string; fail: number })[];
  byTbc: Named[];
  byService: Named[];
  byMethod: Named[];
  byErrorKind: Named[];
  byUser: Named[];
  /** values[weekday 0=Dom..6][hour 0..23] */
  heatmap: number[][];
};

export type BackupInsights = {
  kpis: { runs: number; errors: number; avgMinutes: number; overdueFilters: number };
  daily: { day: string; done: number; error: number; running: number }[];
  errorsByClient: (NamedColored & { clientId: string })[];
  byTrigger: Named[];
  overdue: { clientId: string; client: string; color: string; filter: string; lastBackupAt: string | null }[];
};

export type BackgroundInsights = {
  jobs: { byType: { type: string; done: number; failed: number; running: number; queued: number }[]; avgWaitSeconds: number; retried: number };
  emails: { daily: { day: string; sent: number; failed: number; skipped: number }[] };
  fichaRuns: Named[];
};

export type RubeusInsights = {
  kpis: { calls: number; failures: number; successRate: number; avgMs: number; generations: number; logsSynced: number };
  daily: DayOkFail[];
  latency: { day: string; avg: number | null }[];
  byIntegration: { name: string; ok: number; fail: number }[];
  generationsByTool: Named[];
  generationsByClient: (NamedColored & { clientId: string })[];
  generationsDaily: { day: string; total: number }[];
  logsByCategory: (Named & { avgMs: number })[];
  logsByClient: (NamedColored & { clientId: string })[];
  logsByPortal: Named[];
};

export type OtherIntegrationsInsights = {
  byIntegration: { name: string; ok: number; fail: number; avgMs: number }[];
};

export type SoapSummary = {
  calls: number;
  failures: number;
  successRate: number;
  avgMs: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  /** Calls of the organization in the range that no client or TBC link explains (left out of the numbers above). */
  unidentified: number;
};

/**
 * The one rule for "SOAP calls" on the dashboard (Visão Geral, Integrações and the per-client chart):
 * only calls of the clients the user has access to. `s` is every candidate row, `scoped` the counted ones.
 */
function soapBase(organizationId: string, allowedClientIds: string[], range: Range) {
  // The client of an old log (written before SoapLog had clientId) comes from the TBC sharing its link.
  return Prisma.sql`
    WITH s AS (
      SELECT sl.id, sl.created_at, sl.status, sl.duration, sl.error, sl.error_kind, sl.process, sl.method, sl.user_id,
             COALESCE(sl.client_id, t.client_id) AS cid, COALESCE(sl.tbc_id, t.id) AS tid
      FROM soap_logs sl
      LEFT JOIN tbcs t ON t.link = sl.dataserver AND t.organization_id = sl.organization_id
      WHERE sl.organization_id = ${organizationId}
        AND sl.created_at >= ${range.gte} AND sl.created_at < ${range.lt}
        /* Lets the (organization, client, date) index narrow rows; NULL = logs written before client_id existed. */
        AND (sl.client_id = ANY(${allowedClientIds}::text[]) OR sl.client_id IS NULL)
    )
    , scoped AS (SELECT * FROM s WHERE cid = ANY(${allowedClientIds}::text[]))`;
}

type EmailScope = { userId: string; allowedClientIds: string[] };

export const dashboardIntegrationsService = {
  async getSoapSummary(organizationId: string, allowedClientIds: string[], range: Range): Promise<SoapSummary> {
    const base = soapBase(organizationId, allowedClientIds, range);
    const [[kpi], [unknown]] = await Promise.all([
      prisma.$queryRaw<{ calls: Num; failures: Num; avg: Num; median: Num; p95: Num; max: Num }[]>(Prisma.sql`${base}
          SELECT COUNT(*) AS calls, COUNT(*) FILTER (WHERE error IS NOT NULL) AS failures, AVG(duration) AS avg,
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY duration) AS median,
                 percentile_cont(0.95) WITHIN GROUP (ORDER BY duration) AS p95, MAX(duration) AS max
          FROM scoped`),
      prisma.$queryRaw<{ total: Num }[]>(Prisma.sql`${base}
          SELECT COUNT(*) AS total FROM s WHERE cid IS NULL`),
    ]);
    const calls = n(kpi?.calls);
    const failures = n(kpi?.failures);
    return {
      calls,
      failures,
      successRate: successRate(calls, failures),
      avgMs: Math.round(n(kpi?.avg)),
      medianMs: Math.round(n(kpi?.median)),
      p95Ms: Math.round(n(kpi?.p95)),
      maxMs: n(kpi?.max),
      unidentified: n(unknown?.total),
    };
  },

  /** Success and failure per day (app time zone), with the days without calls in the range. */
  async getSoapDaily(organizationId: string, allowedClientIds: string[], range: Range): Promise<DayOkFail[]> {
    const day = local("created_at");
    const rows = await prisma.$queryRaw<{ key: string; ok: Num; fail: Num }[]>(Prisma.sql`${soapBase(organizationId, allowedClientIds, range)}
        SELECT to_char(${day}, 'YYYY-MM-DD') AS key, COUNT(*) FILTER (WHERE error IS NULL) AS ok, COUNT(*) FILTER (WHERE error IS NOT NULL) AS fail
        FROM scoped GROUP BY 1 ORDER BY 1`);
    return fillDays(
      rows.map((r) => ({ key: r.key, ok: n(r.ok), fail: n(r.fail) })),
      range,
      { ok: 0, fail: 0 }
    );
  },

  /** Calls per day and client, for the chart that tells who made the requests. */
  async getSoapDailyByClient(organizationId: string, allowedClientIds: string[], range: Range): Promise<{ day: string; clientId: string; total: number }[]> {
    const day = local("created_at");
    const rows = await prisma.$queryRaw<{ key: string; cid: string; total: Num }[]>(Prisma.sql`${soapBase(organizationId, allowedClientIds, range)}
        SELECT to_char(${day}, 'YYYY-MM-DD') AS key, cid, COUNT(*) AS total FROM scoped GROUP BY 1, 2`);
    // Same label as `getSoapDaily`'s days: the two are matched by it (toClientChart).
    return rows.map((r) => ({ day: dayLabel(r.key), clientId: r.cid, total: n(r.total) }));
  },

  /** The same rule as `soapBase`, as a Prisma filter (latest executions list). */
  async soapScopeWhere(organizationId: string, allowedClientIds: string[]): Promise<Prisma.SoapLogWhereInput> {
    const tbcs = await prisma.tbc.findMany({ where: { organizationId, clientId: { in: allowedClientIds } }, select: { link: true } });
    return {
      organizationId,
      OR: [{ clientId: { in: allowedClientIds } }, { clientId: null, dataserver: { in: [...new Set(tbcs.map((t) => t.link))] } }],
    };
  },

  /** Failures by kind. Logs written without a kind are classified from their error text, without changing them. */
  async getSoapErrorKinds(organizationId: string, allowedClientIds: string[], range: Range): Promise<Named[]> {
    const rows = await prisma.$queryRaw<{ kind: string | null; message: string | null; is_fault: boolean | null; total: Num }[]>(
      Prisma.sql`${soapBase(organizationId, allowedClientIds, range)}
        SELECT s.error_kind AS kind,
               CASE WHEN s.error_kind IS NULL OR s.error_kind = 'unknown' THEN left(s.error, 400) END AS message,
               (l.xml_response LIKE '%Fault>%') AS is_fault, COUNT(*) AS total
        FROM scoped s JOIN soap_logs l ON l.id = s.id
        WHERE s.error IS NOT NULL GROUP BY 1, 2, 3`
    );
    const totals = new Map<ErrorKind, number>();
    for (const row of rows) {
      let kind = (row.kind && row.kind in ERROR_KIND_LABELS ? row.kind : "unknown") as ErrorKind;
      if (kind === "unknown") kind = classifyErrorMessage(row.message);
      if (kind === "unknown" && row.is_fault) kind = "fault";
      totals.set(kind, (totals.get(kind) ?? 0) + n(row.total));
    }
    return [...totals].map(([kind, value]) => ({ name: ERROR_KIND_LABELS[kind], value })).sort((a, b) => b.value - a.value);
  },

  async getTotvs(organizationId: string, allowedClientIds: string[], range: Range): Promise<TotvsInsights> {
    const base = soapBase(organizationId, allowedClientIds, range);
    const day = local("created_at");

    const [kpis, daily, latency, byClient, byTbc] = await Promise.all([
      this.getSoapSummary(organizationId, allowedClientIds, range),
      this.getSoapDaily(organizationId, allowedClientIds, range),
      prisma.$queryRaw<{ key: string; avg: Num; p95: Num }[]>(Prisma.sql`${base}
          SELECT to_char(${day}, 'YYYY-MM-DD') AS key, AVG(duration) AS avg, percentile_cont(0.95) WITHIN GROUP (ORDER BY duration) AS p95
          FROM scoped WHERE duration IS NOT NULL GROUP BY 1 ORDER BY 1`),
      prisma.$queryRaw<{ cid: string; total: Num; fail: Num }[]>(Prisma.sql`${base}
          SELECT cid, COUNT(*) AS total, COUNT(*) FILTER (WHERE error IS NOT NULL) AS fail FROM scoped GROUP BY cid ORDER BY total DESC LIMIT 12`),
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT t.name AS name, COUNT(*) AS total FROM scoped s JOIN tbcs t ON t.id = s.tid GROUP BY t.name ORDER BY total DESC LIMIT 10`),
    ]);
    const [byService, byMethod, byErrorKind, byUser, heat, slowest] = await Promise.all([
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT process AS name, COUNT(*) AS total FROM scoped GROUP BY process ORDER BY total DESC LIMIT 10`),
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT method::text AS name, COUNT(*) AS total FROM scoped GROUP BY method ORDER BY total DESC LIMIT 10`),
      this.getSoapErrorKinds(organizationId, allowedClientIds, range),
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT COALESCE(u.name, 'Sistema') AS name, COUNT(*) AS total FROM scoped s LEFT JOIN users u ON u.id = s.user_id GROUP BY 1 ORDER BY total DESC LIMIT 10`),
      prisma.$queryRaw<{ dow: Num; hour: Num; total: Num }[]>(Prisma.sql`${base}
          SELECT EXTRACT(DOW FROM ${day}) AS dow, EXTRACT(HOUR FROM ${day}) AS hour, COUNT(*) AS total FROM scoped GROUP BY 1, 2`),
      prisma.$queryRaw<{ id: string; created_at: Date; cid: string; process: string; method: string; duration: Num; error: string | null }[]>(Prisma.sql`${base}
          SELECT id, created_at, cid, process, method::text AS method, duration, left(error, 300) AS error
          FROM scoped WHERE duration IS NOT NULL ORDER BY duration DESC LIMIT 10`),
    ]);

    const clients = await prisma.client.findMany({
      where: { organizationId, id: { in: allowedClientIds } },
      select: { id: true, name: true, color: true },
    });
    const clientById = new Map(clients.map((c) => [c.id, c]));

    const heatmap = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const h of heat) heatmap[n(h.dow)][n(h.hour)] = n(h.total);

    return {
      kpis,
      slowest: slowest.map((r) => ({
        id: r.id,
        createdAt: r.created_at.toISOString(),
        clientId: r.cid,
        client: clientById.get(r.cid)?.name ?? "—",
        color: clientById.get(r.cid)?.color ?? "#6b7280",
        service: WS_NAME_LABELS[r.process as keyof typeof WS_NAME_LABELS] ?? r.process,
        method: r.method,
        durationMs: n(r.duration),
        error: r.error,
      })),
      daily,
      latency: fillDays(
        latency.map((d) => ({ key: d.key, avg: Math.round(n(d.avg)) as number | null, p95: Math.round(n(d.p95)) as number | null })),
        range,
        { avg: null, p95: null }
      ),
      byClient: byClient.map((r) => ({
        clientId: r.cid,
        name: clientById.get(r.cid)?.name ?? "—",
        color: clientById.get(r.cid)?.color ?? "#6b7280",
        value: n(r.total),
        fail: n(r.fail),
      })),
      byTbc: byTbc.map((r) => ({ name: r.name ?? "—", value: n(r.total) })),
      byService: byService.map((r) => ({ name: WS_NAME_LABELS[r.name as keyof typeof WS_NAME_LABELS] ?? r.name ?? "—", value: n(r.total) })),
      byMethod: byMethod.map((r) => ({ name: r.name ?? "—", value: n(r.total) })),
      byErrorKind,
      byUser: byUser.map((r) => ({ name: r.name ?? "Sistema", value: n(r.total) })),
      heatmap,
    };
  },

  async getBackground(organizationId: string, range: Range, emailScope?: EmailScope): Promise<BackgroundInsights> {
    const [jobs, emails, fichaRuns] = await Promise.all([this.getJobs(organizationId, range), this.getEmails(organizationId, range, emailScope), this.getFicha(organizationId, range)]);
    return { jobs, emails, fichaRuns };
  },

  async getBackups(organizationId: string, allowedClientIds: string[], range: Range): Promise<BackupInsights> {
    const clients = await prisma.client.findMany({ where: { organizationId, id: { in: allowedClientIds } }, select: { id: true, name: true, color: true } });
    const clientById = new Map(clients.map((c) => [c.id, c]));
    const day = local("br.started_at");
    const scope = Prisma.sql`br.organization_id = ${organizationId} AND f.client_id = ANY(${allowedClientIds}::text[]) AND br.started_at >= ${range.gte} AND br.started_at < ${range.lt}`;
    const [daily, kpi, errors, triggers, overdue] = await Promise.all([
      prisma.$queryRaw<{ key: string; done: Num; error: Num; running: Num }[]>(Prisma.sql`
        SELECT to_char(${day}, 'YYYY-MM-DD') AS key, COUNT(*) FILTER (WHERE br.status = 'DONE') AS done,
               COUNT(*) FILTER (WHERE br.status = 'ERROR') AS error, COUNT(*) FILTER (WHERE br.status = 'RUNNING') AS running
        FROM backup_runs br JOIN filters f ON f.id = br.filter_id WHERE ${scope}
        GROUP BY 1 ORDER BY 1`),
      prisma.$queryRaw<{ runs: Num; errors: Num; avg: Num }[]>(Prisma.sql`
        SELECT COUNT(*) AS runs, COUNT(*) FILTER (WHERE br.status = 'ERROR') AS errors,
               AVG(EXTRACT(EPOCH FROM (br.finished_at - br.started_at)) / 60) FILTER (WHERE br.finished_at IS NOT NULL) AS avg
        FROM backup_runs br JOIN filters f ON f.id = br.filter_id WHERE ${scope}`),
      prisma.$queryRaw<{ cid: string; total: Num }[]>(Prisma.sql`
        SELECT f.client_id AS cid, COUNT(*) AS total FROM backup_runs br JOIN filters f ON f.id = br.filter_id
        WHERE ${scope} AND br.status = 'ERROR' GROUP BY f.client_id ORDER BY total DESC LIMIT 10`),
      prisma.$queryRaw<{ manual: Num; scheduled: Num }[]>(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE br.executed_by_user_id IS NOT NULL) AS manual,
               COUNT(*) FILTER (WHERE br.executed_by_user_id IS NULL) AS scheduled
        FROM backup_runs br JOIN filters f ON f.id = br.filter_id WHERE ${scope}`),
      // Active filters with a schedule whose next run already passed (or never ran) = late.
      prisma.filter.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: true,
          clientId: { in: allowedClientIds },
          schedule: { not: "NONE" },
          OR: [{ nextRunAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } }, { lastBackupAt: null }],
        },
        select: { filter: true, lastBackupAt: true, clientId: true },
        orderBy: { lastBackupAt: { sort: "asc", nulls: "first" } },
        take: 8,
      }),
    ]);
    const overdueCount = await prisma.filter.count({
      where: {
        organizationId,
        deletedAt: null,
        status: true,
        clientId: { in: allowedClientIds },
        schedule: { not: "NONE" },
        OR: [{ nextRunAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } }, { lastBackupAt: null }],
      },
    });
    return {
      kpis: { runs: n(kpi[0]?.runs), errors: n(kpi[0]?.errors), avgMinutes: Math.round(n(kpi[0]?.avg) * 10) / 10, overdueFilters: overdueCount },
      daily: fillDays(
        daily.map((d) => ({ key: d.key, done: n(d.done), error: n(d.error), running: n(d.running) })),
        range,
        { done: 0, error: 0, running: 0 }
      ),
      errorsByClient: errors.map((r) => ({ clientId: r.cid, name: clientById.get(r.cid)?.name ?? "—", color: clientById.get(r.cid)?.color ?? "#6b7280", value: n(r.total) })),
      byTrigger: [
        { name: "Manual", value: n(triggers[0]?.manual) },
        { name: "Agendado", value: n(triggers[0]?.scheduled) },
      ],
      overdue: overdue.map((f) => ({
        clientId: f.clientId,
        client: clientById.get(f.clientId)?.name ?? "—",
        color: clientById.get(f.clientId)?.color ?? "#6b7280",
        filter: f.filter,
        lastBackupAt: f.lastBackupAt ? f.lastBackupAt.toISOString() : null,
      })),
    };
  },

  async getJobs(organizationId: string, range: Range): Promise<BackgroundInsights["jobs"]> {
    const [byType, wait, retried] = await Promise.all([
      prisma.backgroundJob.groupBy({ by: ["type", "status"], where: { organizationId, createdAt: range }, _count: true }),
      prisma.$queryRaw<{ avg: Num }[]>(Prisma.sql`
        SELECT AVG(EXTRACT(EPOCH FROM (started_at - created_at))) AS avg FROM background_jobs
        WHERE organization_id = ${organizationId} AND created_at >= ${range.gte} AND created_at < ${range.lt} AND started_at IS NOT NULL`),
      prisma.backgroundJob.count({ where: { organizationId, createdAt: range, attempts: { gt: 1 } } }),
    ]);
    const types = new Map<string, { type: string; done: number; failed: number; running: number; queued: number }>();
    for (const row of byType) {
      const entry = types.get(row.type) ?? { type: row.type, done: 0, failed: 0, running: 0, queued: 0 };
      if (row.status === "DONE") entry.done += row._count;
      else if (row.status === "FAILED") entry.failed += row._count;
      else if (row.status === "RUNNING") entry.running += row._count;
      else entry.queued += row._count;
      types.set(row.type, entry);
    }
    return {
      byType: [...types.values()].sort((a, b) => b.done + b.failed - (a.done + a.failed)).slice(0, 10),
      avgWaitSeconds: Math.max(0, Math.round(n(wait[0]?.avg) * 10) / 10),
      retried,
    };
  },

  async getEmails(organizationId: string, range: Range, scope?: EmailScope): Promise<BackgroundInsights["emails"]> {
    // Non-admins: e-mails of their clients, plus their own that belong to no client.
    const visible = scope
      ? Prisma.sql`AND (client_id = ANY(${scope.allowedClientIds}::text[]) OR (client_id IS NULL AND user_id = ${scope.userId}))`
      : Prisma.empty;
    const day = local("created_at");
    const rows = await prisma.$queryRaw<{ key: string; sent: Num; failed: Num; skipped: Num }[]>(Prisma.sql`
      SELECT to_char(${day}, 'YYYY-MM-DD') AS key, COUNT(*) FILTER (WHERE status = 'SENT') AS sent,
             COUNT(*) FILTER (WHERE status = 'FAILED') AS failed, COUNT(*) FILTER (WHERE status = 'SKIPPED') AS skipped
      FROM email_logs WHERE organization_id = ${organizationId} AND created_at >= ${range.gte} AND created_at < ${range.lt} ${visible}
      GROUP BY 1 ORDER BY 1`);
    return {
      daily: fillDays(
        rows.map((r) => ({ key: r.key, sent: n(r.sent), failed: n(r.failed), skipped: n(r.skipped) })),
        range,
        { sent: 0, failed: 0, skipped: 0 }
      ),
    };
  },

  async getFicha(organizationId: string, range: Range): Promise<Named[]> {
    const rows = await prisma.fichaAutomationRun.groupBy({ by: ["status"], where: { organizationId, startedAt: range }, _count: true });
    return rows.map((r) => ({ name: FICHA_STATUS_LABELS[r.status] ?? r.status, value: r._count }));
  },

  async getRubeus(organizationId: string, allowedClientIds: string[], range: Range): Promise<RubeusInsights> {
    const apiScope = Prisma.sql`organization_id = ${organizationId} AND integration IN ('RUBEUS', 'PS_DOCS') AND created_at >= ${range.gte} AND created_at < ${range.lt}`;
    const day = local("created_at");
    const failed = Prisma.sql`(error IS NOT NULL OR http_status >= 400)`;
    const logDay = local("created_at");

    const [kpi, daily, latency, byIntegration, genByTool, genByClient] = await Promise.all([
      prisma.$queryRaw<{ calls: Num; failures: Num; avg: Num }[]>(Prisma.sql`
          SELECT COUNT(*) AS calls, COUNT(*) FILTER (WHERE ${failed}) AS failures, AVG(duration) AS avg FROM api_logs WHERE ${apiScope}`),
      prisma.$queryRaw<{ key: string; ok: Num; fail: Num }[]>(Prisma.sql`
          SELECT to_char(${day}, 'YYYY-MM-DD') AS key, COUNT(*) FILTER (WHERE NOT ${failed}) AS ok, COUNT(*) FILTER (WHERE ${failed}) AS fail
          FROM api_logs WHERE ${apiScope} GROUP BY 1 ORDER BY 1`),
      prisma.$queryRaw<{ key: string; avg: Num }[]>(Prisma.sql`
          SELECT to_char(${day}, 'YYYY-MM-DD') AS key, AVG(duration) AS avg FROM api_logs WHERE ${apiScope} AND duration IS NOT NULL
          GROUP BY 1 ORDER BY 1`),
      prisma.$queryRaw<{ name: string; ok: Num; fail: Num }[]>(Prisma.sql`
          SELECT integration AS name, COUNT(*) FILTER (WHERE NOT ${failed}) AS ok, COUNT(*) FILTER (WHERE ${failed}) AS fail
          FROM api_logs WHERE ${apiScope} GROUP BY integration`),
      prisma.rubeusGeneration.groupBy({ by: ["tool"], where: { organizationId, clientId: { in: allowedClientIds }, createdAt: range }, _count: true }),
      prisma.rubeusGeneration.groupBy({ by: ["clientId"], where: { organizationId, clientId: { in: allowedClientIds }, createdAt: range }, _count: true, orderBy: { _count: { clientId: "desc" } }, take: 10 }),
    ]);
    const [genDaily, logCats, logClients, logPortals, logCount] = await Promise.all([
      prisma.$queryRaw<{ key: string; total: Num }[]>(Prisma.sql`
          SELECT to_char(${logDay}, 'YYYY-MM-DD') AS key, COUNT(*) AS total FROM rubeus_generations
          WHERE organization_id = ${organizationId} AND client_id = ANY(${allowedClientIds}::text[]) AND created_at >= ${range.gte} AND created_at < ${range.lt}
          GROUP BY 1 ORDER BY 1`),
      prisma.$queryRaw<{ name: string | null; total: Num; avg: Num }[]>(Prisma.sql`
          SELECT categories_title AS name, COUNT(*) AS total, AVG(duration) AS avg FROM rubeus_logs
          WHERE organization_id = ${organizationId} AND client_id = ANY(${allowedClientIds}::text[]) AND created_at_rubeus >= ${range.gte} AND created_at_rubeus < ${range.lt}
          GROUP BY categories_title ORDER BY total DESC LIMIT 10`),
      prisma.rubeusLog.groupBy({ by: ["clientId"], where: { organizationId, clientId: { in: allowedClientIds }, createdAtRubeus: range }, _count: true, orderBy: { _count: { clientId: "desc" } }, take: 10 }),
      prisma.rubeusLog.groupBy({ by: ["portalTitle"], where: { organizationId, clientId: { in: allowedClientIds }, createdAtRubeus: range }, _count: true, orderBy: { _count: { portalTitle: "desc" } }, take: 10 }),
      prisma.rubeusLog.count({ where: { organizationId, clientId: { in: allowedClientIds }, createdAtRubeus: range } }),
    ]);

    const clients = await prisma.client.findMany({ where: { organizationId, id: { in: allowedClientIds } }, select: { id: true, name: true, color: true } });
    const clientById = new Map(clients.map((c) => [c.id, c]));
    const colored = (clientId: string, value: number): NamedColored & { clientId: string } => ({
      clientId,
      name: clientById.get(clientId)?.name ?? "—",
      color: clientById.get(clientId)?.color ?? "#6b7280",
      value,
    });

    const calls = n(kpi[0]?.calls);
    const failures = n(kpi[0]?.failures);
    return {
      kpis: {
        calls,
        failures,
        successRate: successRate(calls, failures),
        avgMs: Math.round(n(kpi[0]?.avg)),
        generations: genByTool.reduce((sum, g) => sum + g._count, 0),
        logsSynced: logCount,
      },
      daily: fillDays(
        daily.map((d) => ({ key: d.key, ok: n(d.ok), fail: n(d.fail) })),
        range,
        { ok: 0, fail: 0 }
      ),
      latency: fillDays(
        latency.map((d) => ({ key: d.key, avg: Math.round(n(d.avg)) as number | null })),
        range,
        { avg: null }
      ),
      byIntegration: byIntegration.map((r) => ({ name: API_INTEGRATION_LABELS[r.name] ?? r.name, ok: n(r.ok), fail: n(r.fail) })),
      generationsByTool: genByTool.map((g) => ({ name: RUBEUS_TOOL_LABELS[g.tool] ?? g.tool, value: g._count })),
      generationsByClient: genByClient.map((g) => colored(g.clientId, g._count)),
      generationsDaily: fillDays(
        genDaily.map((d) => ({ key: d.key, total: n(d.total) })),
        range,
        { total: 0 }
      ),
      logsByCategory: logCats.map((c) => ({ name: c.name ?? "Sem categoria", value: n(c.total), avgMs: Math.round(n(c.avg)) })),
      logsByClient: logClients.map((c) => colored(c.clientId, c._count)),
      logsByPortal: logPortals.map((p) => ({ name: p.portalTitle ?? "Sem portal", value: p._count })),
    };
  },

  async getOthers(organizationId: string, range: Range): Promise<OtherIntegrationsInsights> {
    const rows = await prisma.$queryRaw<{ name: string; ok: Num; fail: Num; avg: Num }[]>(Prisma.sql`
      SELECT integration AS name, COUNT(*) FILTER (WHERE error IS NULL AND (http_status IS NULL OR http_status < 400)) AS ok,
             COUNT(*) FILTER (WHERE error IS NOT NULL OR http_status >= 400) AS fail, AVG(duration) AS avg
      FROM api_logs WHERE organization_id = ${organizationId} AND integration NOT IN ('RUBEUS', 'PS_DOCS')
        AND created_at >= ${range.gte} AND created_at < ${range.lt}
      GROUP BY integration ORDER BY COUNT(*) DESC`);
    return {
      byIntegration: rows.map((r) => ({ name: API_INTEGRATION_LABELS[r.name] ?? r.name, ok: n(r.ok), fail: n(r.fail), avgMs: Math.round(n(r.avg)) })),
    };
  },
};

export { WEEKDAYS, BACKUP_STATUS_LABELS, JOB_STATUS_LABELS, EMAIL_STATUS_LABELS };
