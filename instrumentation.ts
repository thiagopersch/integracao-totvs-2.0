import type { Instrumentation } from "next";
import { registerOTel, type InstrumentationOptionOrName } from "@vercel/otel";

export async function register() {
  process.env.TZ = process.env.APP_TZ ?? "UTC";

  // Traces for every request, fetch and Prisma query, exported to Vercel Observability (or any
  // OTLP endpoint set through OTEL_EXPORTER_OTLP_*). Integration calls and jobs add their own spans
  // through lib/tracing.ts#withSpan.
  const instrumentations: InstrumentationOptionOrName[] = ["auto"];
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { PrismaInstrumentation } = await import("@prisma/instrumentation");
    instrumentations.push(new PrismaInstrumentation());
  }
  registerOTel({
    serviceName: "integracao-totvs",
    instrumentations,
    // Google Calendar/People URLs carry e-mail addresses and search terms: never traced
    // (lib/tracing.ts#withSpan still times each call).
    instrumentationConfig: { fetch: { ignoreUrls: [/googleapis\.com\/(calendar|oauth2|token|revoke)/, /oauth2\.googleapis\.com/, /people\.googleapis\.com/] } },
  });

  // Unhandled server errors to Sentry, only when a DSN is set. Tracing stays with @vercel/otel above.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/nextjs");
    const { MONITORING_OPTIONS } = await import("@/lib/monitoring/options");
    Sentry.init({ dsn: process.env.SENTRY_DSN, enableOpenTelemetrySetup: false, enableRuntimeChannelInjection: false, ...MONITORING_OPTIONS });
  }

  // Periodic tasks: QStash schedules → /api/cron/* in production. Long-lived servers (Docker,
  // `next dev`) opt into polling here instead.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.RUN_INPROCESS_SCHEDULERS === "true") {
    const { startInprocessSchedulers } = await import("@/lib/jobs/inprocess-scheduler");
    startInprocessSchedulers();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!process.env.SENTRY_DSN) return;
  const { captureRequestError } = await import("@sentry/nextjs");
  captureRequestError(...args);
};
