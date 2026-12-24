CREATE TABLE "cron_runs" (
    "task" TEXT NOT NULL,
    "last_run_at" TIMESTAMP(3) NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "error" TEXT,
    "duration_ms" INTEGER NOT NULL,

    CONSTRAINT "cron_runs_pkey" PRIMARY KEY ("task")
);
