/** Errors caught by a React error boundary never reach the global handler: report them here. */
export function reportClientError(error: unknown) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return
  void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error))
}
