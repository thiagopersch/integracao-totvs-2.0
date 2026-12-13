/**
 * TOTVS RM › Relatórios. Listing / generating goes through the web's own routes (aliased at
 * /api/mobile/v1/stream/tbc-reports); only the form data and the filter parser live here.
 */
import { listActiveClientsWithTbc } from "@/actions/admin/clients"
import { listAllSistemas } from "@/actions/admin/sistemas"
import { listAllTbcs } from "@/actions/admin/tbcs"
import { extractFilterFields, updateFilterFieldValue, type FilterFieldEntry, type RptReportPar } from "@/utils/tbc-report-parser"
import { rpc, type RpcModule } from "../define"

const RUN = ["tbc_reports", "execute"] as const

const parList = (value: unknown) => (Array.isArray(value) ? (value as RptReportPar[]) : [])

export const reports: RpcModule = {
  "reports.screen": rpc(RUN, async () => {
    const [tbcs, clients, sistemas] = await Promise.all([listAllTbcs(), listActiveClientsWithTbc(), listAllSistemas()])
    return {
      clients: clients.map((c) => ({ id: c.id, name: c.name })),
      tbcs: tbcs.map((t) => ({ id: t.id, name: t.name, link: t.link, clientId: t.client?.id ?? "" })),
      sistemas: sistemas.map((s) => ({ id: s.id, code: s.code, internalName: s.internalName, externalName: s.externalName })),
    }
  }),
  "reports.fields": rpc(RUN, (_ctx, filters: unknown) => extractFilterFields(parList(filters))),
  /** Writes the edited `TABELA.COLUNA` values back into the report's filters. */
  "reports.apply": rpc(RUN, (_ctx, filters: unknown, edits: unknown) =>
    (Array.isArray(edits) ? (edits as (FilterFieldEntry & { next: string })[]) : []).reduce(
      (list, e) => updateFilterFieldValue(list, e.parIndex, e.table, e.column, e.value, e.next),
      parList(filters)
    )
  ),
}
