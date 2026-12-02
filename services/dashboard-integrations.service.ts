import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ERROR_KIND_LABELS, type ErrorKind } from "@/lib/error-kind";
import { WS_NAME_LABELS } from "@/lib/ws-names";
import { APP_TIME_ZONE } from "@/utils/format";

type Range = { gte: Date; lt: Date };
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
  CIELO: "Cielo",
  AI: "IA",
  SMTP: "E-mail (SMTP)",
  GOOGLE_SHEETS: "Google Sheets",
};

export type DayOkFail = { day: string; ok: number; fail: number };
export type DayLatency = { day: string; avg: number; p95: number };
export type Named = { name: string; value: number };
export type NamedColored = Named & { color: string };

export type TotvsInsights = {
  kpis: { calls: number; failures: number; successRate: number; avgMs: number; p95Ms: number; maxMs: number };
  daily: DayOkFail[];
  latency: DayLatency[];
  byClient: (NamedColored & { fail: number })[];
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
  errorsByClient: NamedColored[];
  byTrigger: Named[];
  overdue: { client: string; color: string; filter: string; lastBackupAt: string | null }[];
};

export type BackgroundInsights = {
  jobs: { byType: { type: string; done: number; failed: number; running: number; queued: number }[]; avgWaitSeconds: number; retried: number };
  emails: { daily: { day: string; sent: number; failed: number; skipped: number }[] };
  fichaRuns: Named[];
};

export type RubeusInsights = {
  kpis: { calls: number; failures: number; successRate: number; avgMs: number; generations: number; logsSynced: number };
  daily: DayOkFail[];
  latency: { day: string; avg: number }[];
  byIntegration: { name: string; ok: number; fail: number }[];
  generationsByTool: Named[];
  generationsByClient: NamedColored[];
  generationsDaily: { day: string; total: number }[];
  logsByCategory: (Named & { avgMs: number })[];
  logsByClient: NamedColored[];
  logsByPortal: Named[];
};

export type OtherIntegrationsInsights = {
  byIntegration: { name: string; ok: number; fail: number; avgMs: number }[];
};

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
        -- Lets the (organization, client, date) index narrow rows; NULL = logs written before client_id existed.
        AND (sl.client_id = ANY(${allowedClientIds}::text[]) OR sl.client_id IS NULL)
    )
    , scoped AS (SELECT * FROM s WHERE cid = ANY(${allowedClientIds}::text[]))`;
}

export const dashboardIntegrationsService = {
  async getTotvs(organizationId: string, allowedClientIds: string[], range: Range): Promise<TotvsInsights> {
    const base = soapBase(organizationId, allowedClientIds, range);
    const day = local("created_at");

    const [kpi, daily, latency, byClient, byTbc] = await Promise.all([
      prisma.$queryRaw<{ calls: Num; failures: Num; avg: Num; p95: Num; max: Num }[]>(Prisma.sql`${base}
          SELECT COUNT(*) AS calls, COUNT(*) FILTER (WHERE error IS NOT NULL) AS failures, AVG(duration) AS avg,
                 percentile_cont(0.95) WITHIN GROUP (ORDER BY duration) AS p95, MAX(duration) AS max
          FROM scoped`),
      prisma.$queryRaw<{ day: string; ok: Num; fail: Num }[]>(Prisma.sql`${base}
          SELECT to_char(${day}, 'DD/MM') AS day, COUNT(*) FILTER (WHERE error IS NULL) AS ok, COUNT(*) FILTER (WHERE error IS NOT NULL) AS fail
          FROM scoped GROUP BY date_trunc('day', ${day}), 1 ORDER BY date_trunc('day', ${day})`),
      prisma.$queryRaw<{ day: string; avg: Num; p95: Num }[]>(Prisma.sql`${base}
          SELECT to_char(${day}, 'DD/MM') AS day, AVG(duration) AS avg, percentile_cont(0.95) WITHIN GROUP (ORDER BY duration) AS p95
          FROM scoped WHERE duration IS NOT NULL GROUP BY date_trunc('day', ${day}), 1 ORDER BY date_trunc('day', ${day})`),
      prisma.$queryRaw<{ cid: string; total: Num; fail: Num }[]>(Prisma.sql`${base}
          SELECT cid, COUNT(*) AS total, COUNT(*) FILTER (WHERE error IS NOT NULL) AS fail FROM scoped GROUP BY cid ORDER BY total DESC LIMIT 12`),
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT t.name AS name, COUNT(*) AS total FROM scoped s JOIN tbcs t ON t.id = s.tid GROUP BY t.name ORDER BY total DESC LIMIT 10`),
    ]);
    const [byService, byMethod, byKind, byUser, heat] = await Promise.all([
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT process AS name, COUNT(*) AS total FROM scoped GROUP BY process ORDER BY total DESC LIMIT 10`),
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT method::text AS name, COUNT(*) AS total FROM scoped GROUP BY method ORDER BY total DESC LIMIT 10`),
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT COALESCE(error_kind, 'unknown') AS name, COUNT(*) AS total FROM scoped WHERE error IS NOT NULL GROUP BY 1 ORDER BY total DESC`),
      prisma.$queryRaw<{ name: string | null; total: Num }[]>(Prisma.sql`${base}
          SELECT COALESCE(u.name, 'Sistema') AS name, COUNT(*) AS total FROM scoped s LEFT JOIN users u ON u.id = s.user_id GROUP BY 1 ORDER BY total DESC LIMIT 10`),
      prisma.$queryRaw<{ dow: Num; hour: Num; total: Num }[]>(Prisma.sql`${base}
          SELECT EXTRACT(DOW FROM ${day}) AS dow, EXTRACT(HOUR FROM ${day}) AS hour, COUNT(*) AS total FROM scoped GROUP BY 1, 2`),
    ]);

    const clients = await prisma.client.findMany({
      where: { organizationId, id: { in: allowedClientIds } },
      select: { id: true, name: true, color: true },
    });
    const clientById = new Map(clients.map((c) => [c.id, c]));

    const calls = n(kpi[0]?.calls);
    const failures = n(kpi[0]?.failures);
    const heatmap = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const h of heat) heatmap[n(h.dow)][n(h.hour)] = n(h.total);

    return {
      kpis: {
        calls,
        failures,
        successRate: calls > 0 ? Math.round(((calls - failures) / calls) * 1000) / 10 : 100,
        avgMs: Math.round(n(kpi[0]?.avg)),
        p95Ms: Math.round(n(kpi[0]?.p95)),
        maxMs: n(kpi[0]?.max),
      },
      daily: daily.map((d) => ({ day: d.day, ok: n(d.ok), fail: n(d.fail) })),
      latency: latency.map((d) => ({ day: d.day, avg: Math.round(n(d.avg)), p95: Math.round(n(d.p95)) })),
      byClient: byClient.map((r) => ({
        name: clientById.get(r.cid)?.name ?? "—",
        color: clientById.get(r.cid)?.color ?? "#6b7280",
        value: n(r.total),
        fail: n(r.fail),
      })),
      byTbc: byTbc.map((r) => ({ name: r.name ?? "—", value: n(r.total) })),
      byService: byService.map((r) => ({ name: WS_NAME_LABELS[r.name as keyof typeof WS_NAME_LABELS] ?? r.name ?? "—", value: n(r.total) })),
      byMethod: byMethod.map((r) => ({ name: r.name ?? "—", value: n(r.total) })),
      byErrorKind: byKind.map((r) => ({ name: ERROR_KIND_LABELS[r.name as ErrorKind] ?? "Erro desconhecido", value: n(r.total) })),
      byUser: byUser.map((r) => ({ name: r.name ?? "Sistema", value: n(r.total) })),
      heatmap,
    };
  },

  async getBackground(organizationId: string, range: Range): Promise<BackgroundInsights> {
    const [jobs, emails, fichaRuns] = await Promise.all([this.getJobs(organizationId, range), this.getEmails(organizationId, range), this.getFicha(organizationId, range)]);
    return { jobs, emails, fichaRuns };
  },

  async getBackups(organizationId: string, allowedClientIds: string[], range: Range): Promise<BackupInsights> {
    const clients = await prisma.client.findMany({ where: { organizationId, id: { in: allowedClientIds } }, select: { id: true, name: true, color: true } });
    const clientById = new Map(clients.map((c) => [c.id, c]));
    const day = local("br.started_at");
    const scope = Prisma.sql`br.organization_id = ${organizationId} AND f.client_id = ANY(${allowedClientIds}::text[]) AND br.started_at >= ${range.gte} AND br.started_at < ${range.lt}`;
    const [daily, kpi, errors, triggers, overdue] = await Promise.all([
      prisma.$queryRaw<{ day: string; done: Num; error: Num; running: Num }[]>(Prisma.sql`
        SELECT to_char(${day}, 'DD/MM') AS day, COUNT(*) FILTER (WHERE br.status = 'DONE') AS done,
               COUNT(*) FILTER (WHERE br.status = 'ERROR') AS error, COUNT(*) FILTER (WHERE br.status = 'RUNNING') AS running
        FROM backup_runs br JOIN filters f ON f.id = br.filter_id WHERE ${scope}
        GROUP BY date_trunc('day', ${day}), 1 ORDER BY date_trunc('day', ${day})`),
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
      daily: daily.map((d) => ({ day: d.day, done: n(d.done), error: n(d.error), running: n(d.running) })),
      errorsByClient: errors.map((r) => ({ name: clientById.get(r.cid)?.name ?? "—", color: clientById.get(r.cid)?.color ?? "#6b7280", value: n(r.total) })),
      byTrigger: [
        { name: "Manual", value: n(triggers[0]?.manual) },
        { name: "Agendado", value: n(triggers[0]?.scheduled) },
      ],
      overdue: overdue.map((f) => ({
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

  async getEmails(organizationId: string, range: Range): Promise<BackgroundInsights["emails"]> {
    const day = local("created_at");
    const rows = await prisma.$queryRaw<{ day: string; sent: Num; failed: Num; skipped: Num }[]>(Prisma.sql`
      SELECT to_char(${day}, 'DD/MM') AS day, COUNT(*) FILTER (WHERE status = 'SENT') AS sent,
             COUNT(*) FILTER (WHERE status = 'FAILED') AS failed, COUNT(*) FILTER (WHERE status = 'SKIPPED') AS skipped
      FROM email_logs WHERE organization_id = ${organizationId} AND created_at >= ${range.gte} AND created_at < ${range.lt}
      GROUP BY date_trunc('day', ${day}), 1 ORDER BY date_trunc('day', ${day})`);
    return { daily: rows.map((r) => ({ day: r.day, sent: n(r.sent), failed: n(r.failed), skipped: n(r.skipped) })) };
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
      prisma.$queryRaw<{ day: string; ok: Num; fail: Num }[]>(Prisma.sql`
          SELECT to_char(${day}, 'DD/MM') AS day, COUNT(*) FILTER (WHERE NOT ${failed}) AS ok, COUNT(*) FILTER (WHERE ${failed}) AS fail
          FROM api_logs WHERE ${apiScope} GROUP BY date_trunc('day', ${day}), 1 ORDER BY date_trunc('day', ${day})`),
      prisma.$queryRaw<{ day: string; avg: Num }[]>(Prisma.sql`
          SELECT to_char(${day}, 'DD/MM') AS day, AVG(duration) AS avg FROM api_logs WHERE ${apiScope} AND duration IS NOT NULL
          GROUP BY date_trunc('day', ${day}), 1 ORDER BY date_trunc('day', ${day})`),
      prisma.$queryRaw<{ name: string; ok: Num; fail: Num }[]>(Prisma.sql`
          SELECT integration AS name, COUNT(*) FILTER (WHERE NOT ${failed}) AS ok, COUNT(*) FILTER (WHERE ${failed}) AS fail
          FROM api_logs WHERE ${apiScope} GROUP BY integration`),
      prisma.rubeusGeneration.groupBy({ by: ["tool"], where: { organizationId, clientId: { in: allowedClientIds }, createdAt: range }, _count: true }),
      prisma.rubeusGeneration.groupBy({ by: ["clientId"], where: { organizationId, clientId: { in: allowedClientIds }, createdAt: range }, _count: true, orderBy: { _count: { clientId: "desc" } }, take: 10 }),
    ]);
    const [genDaily, logCats, logClients, logPortals, logCount] = await Promise.all([
      prisma.$queryRaw<{ day: string; total: Num }[]>(Prisma.sql`
          SELECT to_char(${logDay}, 'DD/MM') AS day, COUNT(*) AS total FROM rubeus_generations
          WHERE organization_id = ${organizationId} AND client_id = ANY(${allowedClientIds}::text[]) AND created_at >= ${range.gte} AND created_at < ${range.lt}
          GROUP BY date_trunc('day', ${logDay}), 1 ORDER BY date_trunc('day', ${logDay})`),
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
    const colored = (clientId: string, value: number): NamedColored => ({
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
        successRate: calls > 0 ? Math.round(((calls - failures) / calls) * 1000) / 10 : 100,
        avgMs: Math.round(n(kpi[0]?.avg)),
        generations: genByTool.reduce((sum, g) => sum + g._count, 0),
        logsSynced: logCount,
      },
      daily: daily.map((d) => ({ day: d.day, ok: n(d.ok), fail: n(d.fail) })),
      latency: latency.map((d) => ({ day: d.day, avg: Math.round(n(d.avg)) })),
      byIntegration: byIntegration.map((r) => ({ name: API_INTEGRATION_LABELS[r.name] ?? r.name, ok: n(r.ok), fail: n(r.fail) })),
      generationsByTool: genByTool.map((g) => ({ name: RUBEUS_TOOL_LABELS[g.tool] ?? g.tool, value: g._count })),
      generationsByClient: genByClient.map((g) => colored(g.clientId, g._count)),
      generationsDaily: genDaily.map((d) => ({ day: d.day, total: n(d.total) })),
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
