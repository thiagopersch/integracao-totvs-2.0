import type { ErrorEvent, ExhaustiveDataCollection } from "@sentry/nextjs"

/**
 * Error monitoring carries the error and its stack, nothing else: this app moves TBC passwords,
 * session cookies and student data, so requests, users, variables and breadcrumbs never leave it.
 */
export function scrubText(text: string): string {
  return text
    .replace(/<[\s\S]*>/g, "<xml removido>")
    .replace(/\b(Basic|Bearer)\s+[\w+/=.\-]+/gi, "$1 ***")
    .replace(/((?:senha|password|passwd|token|secret|cookie|apikey|api_key|authorization)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&}]+)/gi, "$1***")
    .replace(/(\w+:\/\/)[^\s/@]+@/g, "$1***@")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<e-mail>")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "<cpf>")
    .replace(/\?[^\s"')]+/g, "?…")
    .replace(/\/(c|share|s)\/[\w-]{8,}/g, "/$1/…")
    .slice(0, 500)
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.request
  delete event.user
  delete event.breadcrumbs
  delete event.extra
  delete event.server_name
  if (event.message) event.message = scrubText(event.message)
  if (event.transaction) event.transaction = scrubText(event.transaction)
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value)
    for (const frame of exception.stacktrace?.frames ?? []) delete frame.vars
  }
  return event
}

export const MONITORING_OPTIONS = {
  maxBreadcrumbs: 0,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: false, response: false },
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 0,
  } satisfies ExhaustiveDataCollection,
  beforeSend: scrubEvent,
}
