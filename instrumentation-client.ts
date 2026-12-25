/** Browser error monitoring (Sentry). Without a DSN at build time the SDK is not even downloaded. */
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  void Promise.all([import("@sentry/nextjs"), import("@/lib/monitoring/options")]).then(([Sentry, { MONITORING_OPTIONS }]) => {
    Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN, ...MONITORING_OPTIONS })
  })
}

export {}
