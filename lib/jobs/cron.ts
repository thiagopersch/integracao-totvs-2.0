import { logger } from "@/lib/logger";

/**
 * The periodic tasks, shared by the QStash schedules (`/api/cron/<task>`, see
 * scripts/sync-qstash-schedules.ts) and the in-process pollers (instrumentation.ts, only with
 * RUN_INPROCESS_SCHEDULERS=true). Each tick is cheap: it finds what is due and enqueues jobs.
 */
export const CRON_TASKS = {
  backup: {
    cron: "* * * * *",
    async run() {
      const { backupService } = await import("@/services/backup.service");
      return backupService.runDueScheduledBackups();
    },
  },
  "project-deadline": {
    cron: "*/15 * * * *",
    async run() {
      const { withLock } = await import("@/lib/locks");
      const { projectDeadlineService } = await import("@/services/project-deadline.service");
      const outcome = await withLock("scheduler:project-deadline", 10 * 60_000, () => projectDeadlineService.runDueDateAlerts());
      return outcome.skipped ? { created: 0, skipped: "locked" } : outcome.value;
    },
  },
  "project-risks": {
    // Daily at 08:00 UTC (05:00 BRT): auto risks re-evaluated + one e-mail per analyst and project.
    cron: "0 8 * * *",
    async run() {
      const { withLock } = await import("@/lib/locks");
      const { projectRiskAutomationService } = await import("@/services/project-risk-automation.service");
      const outcome = await withLock("scheduler:project-risks", 30 * 60_000, () => projectRiskAutomationService.runDaily());
      return outcome.skipped ? { skipped: "locked" } : outcome.value;
    },
  },
  "demand-report": {
    cron: "* * * * *",
    async run() {
      const { demandReportService } = await import("@/services/demand-report.service");
      return demandReportService.runDueSchedules();
    },
  },
  "rubeus-routine": {
    // Cheap tick: the hour of the daily search (08:00 by default) lives in the settings.
    cron: "* * * * *",
    async run() {
      const { rubeusRoutineService } = await import("@/services/rubeus-routine.service");
      return rubeusRoutineService.runDue();
    },
  },
  "rubeus-purge": {
    cron: "30 7 * * *",
    async run() {
      const { withLock } = await import("@/lib/locks");
      const { rubeusRoutineService } = await import("@/services/rubeus-routine.service");
      const outcome = await withLock("scheduler:rubeus-purge", 10 * 60_000, () => rubeusRoutineService.purge());
      return outcome.skipped ? { skipped: "locked" } : outcome.value;
    },
  },
  housekeeping: {
    // Daily at 06:40 UTC: idle accounts and old logs, only what the security policy asks for.
    cron: "40 6 * * *",
    async run() {
      const { withLock } = await import("@/lib/locks");
      const { housekeepingService } = await import("@/services/housekeeping.service");
      const { notificationService } = await import("@/services/notification.service");
      const outcome = await withLock("scheduler:housekeeping", 30 * 60_000, async () => {
        const digests = await notificationService.sendDailyDigests().catch((error) => ({ error: (error as Error).message }));
        return { housekeeping: await housekeepingService.runDaily(), digests };
      });
      return outcome.skipped ? { skipped: "locked" } : outcome.value;
    },
  },
  "tbc-monitor": {
    // Cheap tick: the interval between checks of each TBC lives in the settings (off by default).
    cron: "*/5 * * * *",
    async run() {
      const { withLock } = await import("@/lib/locks");
      const { tbcMonitorService } = await import("@/services/tbc-monitor.service");
      // The public form pages share this tick: each one has its own interval.
      const { formMonitorService } = await import("@/services/form-monitor.service");
      const outcome = await withLock("scheduler:tbc-monitor", 10 * 60_000, async () => ({
        tbc: await tbcMonitorService.runDue(),
        forms: await formMonitorService.runDue().catch((error) => ({ error: (error as Error).message })),
      }));
      return outcome.skipped ? { skipped: "locked" } : outcome.value;
    },
  },
  "contract-expiry": {
    // Daily at 11:20 UTC (08:20 BRT).
    cron: "20 11 * * *",
    async run() {
      const { withLock } = await import("@/lib/locks");
      const { contractExpiryService } = await import("@/services/contract-expiry.service");
      const outcome = await withLock("scheduler:contract-expiry", 10 * 60_000, () => contractExpiryService.runDaily());
      return outcome.skipped ? { skipped: "locked" } : outcome.value;
    },
  },
  "sheet-sync": {
    cron: "* * * * *",
    async run() {
      const { demandSheetSyncService } = await import("@/services/demand-sheet-sync.service");
      return demandSheetSyncService.runDue();
    },
  },
} as const;

export type CronTask = keyof typeof CRON_TASKS;

export function isCronTask(value: string): value is CronTask {
  return Object.prototype.hasOwnProperty.call(CRON_TASKS, value);
}

/** The single every-minute trigger of vercel.json (`/api/cron/tick`): one invocation instead of one per task. */
export const TICK = "tick";

export const MINUTE_TASKS = (Object.keys(CRON_TASKS) as CronTask[]).filter((task) => CRON_TASKS[task].cron === "* * * * *");

/** All of them side by side: one failing (already logged and recorded) does not stop the others. */
export async function runMinuteTasks() {
  const settled = await Promise.allSettled(MINUTE_TASKS.map((task) => runCronTask(task)));
  const outcomes = MINUTE_TASKS.map((task, i) => {
    const outcome = settled[i];
    return [task, outcome.status === "fulfilled" ? outcome.value : { error: (outcome.reason as Error).message }] as const;
  });
  return { result: Object.fromEntries(outcomes), failed: settled.some((outcome) => outcome.status === "rejected") };
}

/** For Settings > Saúde. A failure to record never fails the task itself. */
async function recordRun(task: CronTask, started: number, error?: string) {
  const data = { lastRunAt: new Date(), ok: !error, error: error?.slice(0, 500) ?? null, durationMs: Date.now() - started };
  try {
    const { prisma } = await import("@/lib/prisma");
    await prisma.cronRun.upsert({ where: { task }, create: { task, ...data }, update: data });
  } catch (failure) {
    logger.debug("Execução do cron não registrada", { task, error: (failure as Error).message });
  }
}

export async function runCronTask(task: CronTask): Promise<unknown> {
  const started = Date.now();
  try {
    const result = await CRON_TASKS[task].run();
    logger.debug(`Cron ${task} concluído em ${Date.now() - started} ms`, { result: result as Record<string, unknown> });
    await recordRun(task, started);
    return result;
  } catch (error) {
    logger.error(`Cron ${task} falhou`, { error: (error as Error).message });
    await recordRun(task, started, (error as Error).message);
    throw error;
  }
}
