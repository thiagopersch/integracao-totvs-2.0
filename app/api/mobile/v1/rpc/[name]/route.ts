import { NextResponse } from "next/server"
import { ForbiddenError } from "@/lib/rbac"
import { getRequestContext } from "@/lib/tenant"
import { MobileApiError, mobileRoute, readJson, unwrapAction } from "@/lib/mobile-api"
import { rpcRegistry } from "@/lib/mobile-rpc/registry"
import { grantLabel, isFailedActionResult, passesGrant, toEntryArgs, toJson } from "@/lib/mobile-rpc/dispatch"

/**
 * `POST /api/mobile/v1/rpc/<name>` with `{ "args": [...] }` → `{ "result": … }`.
 *
 * Runs one allow-listed procedure (lib/mobile-rpc/registry.ts): the same Server Action / query the
 * web page uses, so validation, permissions, client scope, audit and side effects are the web's.
 * The entry's grant is checked first; an action's `{ success: false }` becomes 422 (or 409 when it
 * needs confirmation) with the action's message and field errors.
 */
/** As long as app/api/ai-assistant/propose/route.ts: assistant.propose waits for the AI provider. */
export const maxDuration = 300

export const POST = mobileRoute<{ name: string }>(async (request, { name }) => {
  const entry = rpcRegistry.get(name)
  if (!entry) throw new MobileApiError(404, "NOT_FOUND", "Função indisponível no aplicativo.")

  const ctx = await getRequestContext()
  if (!passesGrant(entry.grant, ctx.permissions)) throw new ForbiddenError(...grantLabel(entry.grant))

  const body = await readJson<{ args?: unknown }>(request)
  const args = toEntryArgs(entry, body.args)
  if (!args) throw new MobileApiError(400, "INVALID_BODY", "Argumentos inválidos.")

  const result = await (entry.run as (...a: unknown[]) => unknown)(ctx, ...args)
  if (isFailedActionResult(result)) unwrapAction(result as never)

  return new NextResponse(toJson({ result }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
})
