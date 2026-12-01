/** Client a saved SOAP call (favorite/template) belongs to — stored in its builder snapshot (`context.clientId`). */
export function savedCallClientId(context: unknown): string | null {
  const id = (context as { clientId?: unknown } | null)?.clientId
  return typeof id === "string" && id ? id : null
}
