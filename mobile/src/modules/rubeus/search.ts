/** Searches the structure already read, in batches small enough for one request each. */
import { rpcWithTimeout } from "@/api/rpc"

export type Hit = {
  id: string
  portal: string
  processo: string
  etapa?: string
  passo?: string
  feedback?: string
  pagina?: string
  popup?: string
  caminho?: string
  componente: string
  nomeComponente?: string
  categoria: string
  tipoUso: string
  detalheUso?: string
  oculto: string
  motivoOculto?: string
  componentId?: number
}
export type ScopeEvent = { type: string } & Record<string, unknown>

const BATCH_CHARS = 1_000_000

export async function searchScope(events: ScopeEvent[], term: string, exact: boolean, portal: string): Promise<Hit[]> {
  const hits: Hit[] = []
  let batch: ScopeEvent[] = []
  let size = 0
  const send = async () => {
    if (!batch.length) return
    const res = await rpcWithTimeout<{ hits: Hit[] }>(120_000, "rubeus.search.run", batch, term, exact, portal)
    hits.push(...res.hits)
    batch = []
    size = 0
  }
  for (const event of events) {
    const length = JSON.stringify(event).length
    if (size + length > BATCH_CHARS) await send()
    batch.push(event)
    size += length
  }
  await send()
  return hits
}
