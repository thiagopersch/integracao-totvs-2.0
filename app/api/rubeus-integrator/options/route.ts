import { listIntegratorOptions } from "@/lib/rubeus-integrator/server/api"
import { integratorRequest } from "@/lib/rubeus-integrator/server/route"
import { integratorOptionsSchema } from "@/schemas/rubeus-integrator.schema"

/** Choices of the SQL and method filters. */
export function POST(request: Request) {
  return integratorRequest(request, "integrador-filtros", integratorOptionsSchema, async (http, identity) => {
    const data = await listIntegratorOptions(http, identity)
    return { data, summary: { sentencas: data.sentences.length, metodos: data.methods.length } }
  })
}
