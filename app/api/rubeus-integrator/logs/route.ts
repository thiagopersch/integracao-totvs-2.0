import { listIntegratorLogs } from "@/lib/rubeus-integrator/server/api"
import { integratorRequest } from "@/lib/rubeus-integrator/server/route"
import { integratorLogsSchema } from "@/schemas/rubeus-integrator.schema"

/** Logs of "Integração TOTVS" for the accessed client: the most recent ones, or a filtered search. */
export function POST(request: Request) {
  return integratorRequest(request, "integrador-logs", integratorLogsSchema, async (http, identity, { filter }) => {
    const logs = await listIntegratorLogs(http, identity, filter)
    return { data: { logs }, summary: { logs: logs.length } }
  })
}
