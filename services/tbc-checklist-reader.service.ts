import { soapService, SoapPermissionDeniedError } from "@/services/soap.service"
import { soapEndpointService } from "@/services/soap-endpoint.service"
import { tbcService } from "@/services/tbc.service"
import { escapeXml, type SoapContext } from "@/utils/soap-envelope"
import { parseDataServerSchema, parseReadViewResult } from "@/utils/soap-schema"
import type { WsName } from "@/lib/ws-names"
import { buildChecklistFiltro, type LinkFilter } from "@/lib/tbc-checklist-filtro"
import { MAX_LINK_TUPLES } from "@/lib/tbc-checklist-links"
import { buildTableResult, rowsForTable, rowValue, toFieldMeta, type ChecklistMainRecord } from "@/lib/tbc-checklist-records"
import type {
  ChecklistContext,
  ChecklistParent,
  ChecklistRelatedGroup,
  ChecklistTableMeta,
} from "@/lib/tbc-checklist-types"

/**
 * Read side of the TOTVS checklist: GetSchema / ReadView / ReadRecord of a Data Server through the
 * TBC's credentials. It knows nothing about who is asking — the caller (a Server Action after
 * `requirePermission`, or a share-link handler after its own whitelist) hands in the scope and is
 * responsible for deciding WHAT may be read.
 */
export type ChecklistReaderScope = {
  organizationId: string
  allowedClientIds: string[]
  /** Absent for share-link visitors (no user behind the call). */
  userId?: string
}

/** Runs `fn` over `items` with at most `limit` in flight, preserving order. */
export async function mapWithLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

/** Every checklist operation's failure shape. `permissionDenied` = the TBC user has no access to the
 *  Data Server in TOTVS (already logged by soapService) — the screen shows a dedicated message
 *  for it instead of a generic error. */
export function checklistFailure(error: unknown) {
  return {
    success: false as const,
    error: (error as Error).message,
    permissionDenied: error instanceof SoapPermissionDeniedError,
  }
}

/** Max main-table rows loaded per Data Server — each one costs a ReadRecord round-trip. */
export const MAX_PARENTS = 50

/** Most links one Data Server is filtered by (same cap as the saved checklist). */
export const MAX_LINKS = 10

/** Most ReadRecords one `mainRecords` call runs — the client sends small batches. */
export const MAX_RECORDS_PER_CALL = 10

/** Resolves the TBC credentials, the Data Server web service and the Contexto once, then runs
 *  any number of Data Server operations through the same auth-then-execute path. */
export async function openChecklistSession(scope: ChecklistReaderScope, tbcId: string, context?: ChecklistContext) {
  const credentials = await tbcService.getCredentialsForRequest(tbcId, scope.organizationId, scope.allowedClientIds)
  const dataserverType = await soapEndpointService.getActiveTypeByKey("dataserver")
  const wsName = dataserverType.suffix as WsName
  const soapContext: SoapContext = { ...context, user: credentials.user }

  async function run(method: "GETSCHEMA" | "READVIEW" | "READRECORD", xml: string) {
    const res = await soapService.execute({ tbc: credentials, wsName, method, xml, context: soapContext }, scope.organizationId, scope.userId)
    return res.xmlResponse
  }

  return {
    getSchema: (dataserverCode: string) =>
      run("GETSCHEMA", `<GetSchema>\n  <DataServerName>${escapeXml(dataserverCode)}</DataServerName>\n</GetSchema>`),
    readView: (dataserverCode: string, filtro: string) =>
      run(
        "READVIEW",
        filtro
          ? `<ReadView>\n  <DataServerName>${escapeXml(dataserverCode)}</DataServerName>\n  <Filtro>${escapeXml(filtro)}</Filtro>\n</ReadView>`
          : `<ReadView>\n  <DataServerName>${escapeXml(dataserverCode)}</DataServerName>\n</ReadView>`
      ),
    /** The record's whole DataSet — every column of the main table plus all its child tables
     *  (unlike ReadView, which only brings the columns of the Data Server's view). */
    readRecord: async (dataserverCode: string, primaryKey: string) =>
      parseReadViewResult(
        await run(
          "READRECORD",
          `<ReadRecord>\n  <DataServerName>${escapeXml(dataserverCode)}</DataServerName>\n  <PrimaryKey>${escapeXml(primaryKey)}</PrimaryKey>\n</ReadRecord>`
        )
      ),
  }
}

/** Rejects a malformed `links` input (the client sends it): too many links/tuples, a tuple whose
 *  size differs from its fields, or an oversized value. */
export function invalidLinks(links: LinkFilter[] | undefined): string | null {
  if (!links) return null
  if (links.length > MAX_LINKS) return `No máximo ${MAX_LINKS} vínculos por Data Server.`
  for (const link of links) {
    if (!link.fields.length || link.fields.length > MAX_LINKS) return "Vínculo com campos inválidos."
    if (link.tuples.length > MAX_LINK_TUPLES) return `No máximo ${MAX_LINK_TUPLES} valores por vínculo.`
    if (link.tuples.some((t) => t.length !== link.fields.length || t.some((v) => typeof v !== "string" || v.length > 100))) {
      return "Vínculo com valores inválidos."
    }
  }
  return null
}

export const tbcChecklistReader = {
  /** GetSchema of one Data Server, tables → fields (first table = main table). */
  async schemaTables(scope: ChecklistReaderScope, input: { tbcId: string; dataserverCode: string; context?: ChecklistContext }) {
    const session = await openChecklistSession(scope, input.tbcId, input.context)
    return parseDataServerSchema(await session.getSchema(input.dataserverCode))
  },

  /**
   * Step 1 of loading a Data Server's MAIN table (the client then asks for the records in batches,
   * so it can show progress): GetSchema + ReadView, scoped by known values — `pkValues` may carry
   * e.g. CODCOLIGADA/IDPS of the selected processo; only those naming a main-table column
   * (case-insensitive) and non-empty become the filtro. A Data Server linked to others also gets
   * `links`: the value tuples of its parents' loaded rows, ANDed with the processo's `pkValues`.
   *
   * ReadView only finds WHICH rows match (it returns just the columns of the Data Server's view),
   * so the values come from one ReadRecord per matched row (`mainRecords`, keyed by `primaryKeys`).
   * With no primary key there is no ReadRecord: `primaryKeys` is empty and the view columns are all
   * there is.
   */
  async mainView(
    scope: ChecklistReaderScope,
    input: { tbcId: string; dataserverCode: string; pkValues: Record<string, string>; links?: LinkFilter[]; context: ChecklistContext }
  ) {
    const linkError = invalidLinks(input.links)
    if (linkError) return { success: false as const, error: linkError, permissionDenied: false }
    const session = await openChecklistSession(scope, input.tbcId, input.context)
    const tables = parseDataServerSchema(await session.getSchema(input.dataserverCode)).map(toFieldMeta)
    const mainTable = tables[0]
    if (!mainTable) {
      return { success: false as const, error: `Nenhuma tabela encontrada no schema do Data Server "${input.dataserverCode}".`, permissionDenied: false }
    }

    const pkFieldNames = mainTable.fields.filter((f) => f.isPrimaryKey).map((f) => f.name)
    const mainFieldNames = mainTable.fields.map((f) => f.name)
    const links = input.links ?? []
    // Matched against every main-table column (not only the PK), so e.g. the áreas ofertadas of a
    // processo are found by CODCOLIGADA + IDPS whether or not IDPS is part of that table's own key.
    const { filtro, appliedFilter } = buildChecklistFiltro(mainTable.name, mainFieldNames, input.pkValues, links)
    // A link whose parent has no row (`null` filtro) leaves nothing to load here.
    const allViewRows =
      filtro === null ? [] : rowsForTable(parseReadViewResult(await session.readView(input.dataserverCode, filtro)), mainTable.name)
    const viewRows = allViewRows.slice(0, MAX_PARENTS)
    const primaryKeys = pkFieldNames.length ? viewRows.map((row) => pkFieldNames.map((name) => row[name] ?? "").join(";")) : []

    return {
      success: true as const,
      tables,
      mainTable: mainTable.name,
      appliedFilter,
      viewRows,
      primaryKeys,
      truncated: allViewRows.length > MAX_PARENTS,
    }
  },

  /**
   * Step 2: the full main-table record (every column — unlike ReadView) of each primary key, one
   * ReadRecord each, at most 4 in flight. A failed row is reported in its slot (the client falls
   * back to its ReadView columns); no access to the Data Server fails the whole call.
   */
  async mainRecords(
    scope: ChecklistReaderScope,
    input: { tbcId: string; dataserverCode: string; context: ChecklistContext; mainTable: string; primaryKeys: string[] }
  ) {
    if (input.primaryKeys.length > MAX_RECORDS_PER_CALL) {
      return { success: false as const, error: `No máximo ${MAX_RECORDS_PER_CALL} registros por chamada.`, permissionDenied: false }
    }
    const session = await openChecklistSession(scope, input.tbcId, input.context)
    const records: ChecklistMainRecord[] = await mapWithLimit(input.primaryKeys, 4, async (primaryKey) => {
      try {
        const row = rowsForTable(await session.readRecord(input.dataserverCode, primaryKey), input.mainTable)[0]
        return row ? { primaryKey, row } : { primaryKey, row: null, error: "ReadRecord não retornou o registro." }
      } catch (error) {
        // No access to this Data Server fails the whole load (shown as such), not just this row.
        if (error instanceof SoapPermissionDeniedError) throw error
        return { primaryKey, row: null, error: (error as Error).message }
      }
    })
    return { success: true as const, records }
  },

  /**
   * Lazily loads related (child) tables of a Data Server when the tab showing them is opened.
   * ReadRecord returns the record's whole DataSet, child tables included, so it runs once per
   * requested parent row and keeps the rows of each requested table. When `matchValues` (e.g.
   * CODCOLIGADA + IDPS) name columns a table actually has, its rows are also checked against them.
   */
  async relatedTable(
    scope: ChecklistReaderScope,
    input: {
      tbcId: string
      dataserverCode: string
      tables: ChecklistTableMeta[]
      parents: ChecklistParent[]
      matchValues: Record<string, string>
      context: ChecklistContext
    }
  ) {
    if (!input.parents.length) {
      return {
        success: false as const,
        error: "Nenhum registro da tabela principal (ou Data Server sem chave primária) — não é possível carregar as tabelas relacionadas.",
        permissionDenied: false,
      }
    }
    const session = await openChecklistSession(scope, input.tbcId, input.context)
    const matchEntries = Object.entries(input.matchValues).filter(([, v]) => v.trim() !== "")
    const matches = (row: Record<string, string>) =>
      matchEntries.every(([field, expected]) => {
        const actual = rowValue(row, field)
        return actual === undefined || actual.trim() === expected.trim()
      })

    const groups: ChecklistRelatedGroup[] = await mapWithLimit(input.parents, 4, async (parent) => {
      const dataTables = await session.readRecord(input.dataserverCode, parent.primaryKey)
      return {
        parentKey: parent.key,
        results: Object.fromEntries(
          input.tables.map((table) => [
            table.name,
            buildTableResult(table, rowsForTable(dataTables, table.name).filter(matches), `${parent.key}-${table.name}`),
          ])
        ),
      }
    })

    return { success: true as const, groups }
  },
}
