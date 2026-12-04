"use server"

import { requirePermission } from "@/lib/rbac"
import { parseDataServerRelations, parseDataServerSchema, parseReadViewResult } from "@/utils/soap-schema"
import { buildPkFiltro, type LinkFilter } from "@/lib/tbc-checklist-filtro"
import { rowsForTable } from "@/lib/tbc-checklist-records"
import { findNameField, toProcessoOptions } from "@/lib/tbc-checklist-processos"
import { buildChecklistSql, type ChecklistSqlDataserver } from "@/lib/tbc-checklist-sql"
import { tbcChecklistService } from "@/services/tbc-checklist.service"
import {
  checklistFailure as failure,
  mapWithLimit,
  openChecklistSession,
  tbcChecklistReader,
} from "@/services/tbc-checklist-reader.service"
import type {
  ChecklistContext,
  ChecklistParent,
  ChecklistTableMeta,
} from "@/lib/tbc-checklist-types"

export type {
  ChecklistContext,
  ChecklistFieldMeta,
  ChecklistFieldRow,
  ChecklistParent,
  ChecklistRecord,
  ChecklistRelatedGroup,
  ChecklistTableMeta,
  ChecklistTableResult,
} from "@/lib/tbc-checklist-types"

/** Same scope the reader runs with: the signed-in user's, after the permission check. */
async function readerScope() {
  const { organizationId, allowedClientIds, userId } = await requirePermission("tbc_checklist", "read")
  return { organizationId, allowedClientIds, userId }
}

/** Resolves the TBC credentials, the Data Server web service and the Contexto once, then runs
 *  any number of Data Server operations through the same auth-then-execute path. */
async function openDataserverSession(tbcId: string, context?: ChecklistContext) {
  return openChecklistSession(await readerScope(), tbcId, context)
}

/**
 * Only `GetSchema` for one Data Server — used to discover its tables/fields (and primary keys) as
 * soon as a Data Server is picked, before any ReadView is run, so the filtro editor can be
 * pre-filled with a `TABLE.PKFIELD = ''` template. Same auth-then-check-then-execute path as
 * everything else (`soapService.execute`).
 */
export async function fetchDataserverSchema(input: { tbcId: string; dataserverCode: string; context?: ChecklistContext }) {
  try {
    const tables = await tbcChecklistReader.schemaTables(await readerScope(), input)
    if (!tables.length) {
      return { success: false as const, error: `Nenhuma tabela encontrada no schema do Data Server "${input.dataserverCode}".`, permissionDenied: false }
    }
    return { success: true as const, tables }
  } catch (error) {
    return failure(error)
  }
}

/**
 * GetSchema for several Data Servers in one call, at most 4 against TOTVS at a time — Server
 * Actions run one at a time per client, so a client-side loop of fetchDataserverSchema queued.
 */
export async function fetchDataserverSchemas(input: { tbcId: string; dataserverCodes: string[]; context?: ChecklistContext }) {
  const codes = [...new Set(input.dataserverCodes)].slice(0, 20)
  const results = await mapWithLimit(codes, 4, (dataserverCode) =>
    fetchDataserverSchema({ tbcId: input.tbcId, dataserverCode, context: input.context })
  )
  return Object.fromEntries(codes.map((code, i) => [code, results[i]]))
}

/**
 * Step 1 of loading a Data Server's MAIN table (the client then asks for the records in batches,
 * so it can show progress): GetSchema + ReadView, scoped by known values — `pkValues` may carry
 * e.g. CODCOLIGADA/IDPS of the selected processo; only those naming a main-table column
 * (case-insensitive) and non-empty become the filtro (`TABLE.FIELD = 'value' AND ...`). `context`
 * (coligada/filial/tipo de curso) is always sent, mirroring the SOAP Builder — TOTVS RM uses it to
 * resolve the base before applying the filtro.
 *
 * A Data Server linked to others also gets `links`: the value tuples of its parents' loaded rows
 * (`buildLinkFiltro` — e.g. `IDAREAINTERESSE IN (...)`), ANDed with the processo's `pkValues`. A
 * link with no tuple (its parent has no row) means no row here either — no ReadView runs.
 *
 * ReadView only finds WHICH rows match: it returns just the columns of the Data Server's view
 * (13 of the 117 SPSProcessoSeletivo columns, for instance), so every other field would look "não
 * configurado". The values therefore come from one ReadRecord per matched row
 * (`fetchChecklistMainRecords`, keyed by `primaryKeys`). With no primary key there is no
 * ReadRecord: `primaryKeys` is empty and the view columns are all there is.
 */
export async function fetchChecklistMainView(input: {
  tbcId: string
  dataserverCode: string
  pkValues: Record<string, string>
  links?: LinkFilter[]
  context: ChecklistContext
}) {
  try {
    return await tbcChecklistReader.mainView(await readerScope(), input)
  } catch (error) {
    return failure(error)
  }
}

/**
 * Step 2: the full main-table record (every column — unlike ReadView) of each primary key, one
 * ReadRecord each, at most 4 in flight. A failed row is reported in its slot (the client falls
 * back to its ReadView columns); no access to the Data Server fails the whole call.
 */
export async function fetchChecklistMainRecords(input: {
  tbcId: string
  dataserverCode: string
  context: ChecklistContext
  mainTable: string
  primaryKeys: string[]
}) {
  try {
    return await tbcChecklistReader.mainRecords(await readerScope(), input)
  } catch (error) {
    return failure(error)
  }
}

/**
 * Lazily loads related (child) tables of a Data Server — e.g. SPSFormaInscricaoPS of
 * EduPSProcessoSeletivoData — when the tab showing them is opened. ReadRecord returns the record's
 * whole DataSet, child tables included, so it runs once per requested parent row (`parents`, from
 * `fetchChecklistMainTable` — only the área being viewed, or all of them) and keeps the rows of
 * each requested table. When `matchValues` (e.g. CODCOLIGADA + IDPS) name columns a table actually
 * has, its rows are also checked against them.
 */
export async function fetchChecklistRelatedTable(input: {
  tbcId: string
  dataserverCode: string
  tables: ChecklistTableMeta[]
  parents: ChecklistParent[]
  matchValues: Record<string, string>
  context: ChecklistContext
}) {
  try {
    return await tbcChecklistReader.relatedTable(await readerScope(), input)
  } catch (error) {
    return failure(error)
  }
}

/**
 * Lists the processos seletivos of a Data Server (EduPSProcessoSeletivoData by default) so the user
 * can pick which ones the checklist keeps — only run when adding processos, never to show the
 * checklist. Scoped by the Contexto's coligada and, when given, one IDPS; empty IDPS = all of them.
 */
export async function searchProcessosSeletivos(input: {
  tbcId: string
  dataserverCode: string
  context: ChecklistContext
  idps?: string
}) {
  try {
    const idps = input.idps?.trim() ?? ""
    if (idps && !/^\d+$/.test(idps)) {
      return { success: false as const, error: "IDPS deve ser um número.", permissionDenied: false }
    }
    const session = await openDataserverSession(input.tbcId, input.context)
    const mainTable = parseDataServerSchema(await session.getSchema(input.dataserverCode))[0]
    if (!mainTable) {
      return { success: false as const, error: `Nenhuma tabela encontrada no schema do Data Server "${input.dataserverCode}".`, permissionDenied: false }
    }
    const fieldNamed = (name: string) => mainTable.fields.find((f) => f.name.toUpperCase() === name)?.name
    const coligadaField = fieldNamed("CODCOLIGADA")
    const idpsField = fieldNamed("IDPS")
    if (!coligadaField || !idpsField) {
      return {
        success: false as const,
        error: `O Data Server "${input.dataserverCode}" não tem os campos CODCOLIGADA e IDPS — não é um Data Server de processos seletivos.`,
        permissionDenied: false,
      }
    }

    const filtro = buildPkFiltro(mainTable.name, {
      [coligadaField]: String(input.context.coligate),
      ...(idps ? { [idpsField]: idps } : {}),
    })
    const rows = rowsForTable(parseReadViewResult(await session.readView(input.dataserverCode, filtro)), mainTable.name)
    return { success: true as const, processos: toProcessoOptions(rows, findNameField(mainTable.fields), input.context) }
  } catch (error) {
    return failure(error)
  }
}

/**
 * The RB.PS.VALIDA.1–4 Consultas SQL (Oracle and SQL Server) of a saved checklist: each Data
 * Server's GetSchema — tables, primary keys and XSD relations — plus its picked fields, turned into
 * SQL by `buildChecklistSql`. Only GetSchema runs: the SQL depends on the structure, not on data.
 */
export async function generateChecklistSql(input: { tbcId: string; checklistId: string; context?: ChecklistContext }) {
  try {
    const { organizationId, allowedClientIds } = await requirePermission("tbc_checklist", "read")
    const checklist = await tbcChecklistService.getById(input.checklistId, organizationId, allowedClientIds)
    if (!checklist || checklist.tbcId !== input.tbcId) {
      return { success: false as const, error: "Checklist não encontrado ou fora do seu escopo de acesso.", permissionDenied: false }
    }
    if (!checklist.dataservers.length) {
      return { success: false as const, error: "Adicione ao menos um Data Server ao checklist para gerar a SQL.", permissionDenied: false }
    }
    const session = await openDataserverSession(input.tbcId, input.context)
    const dataservers: ChecklistSqlDataserver[] = await mapWithLimit(checklist.dataservers, 4, async (d) => {
      const xml = await session.getSchema(d.dataserverCode)
      return {
        code: d.dataserverCode,
        fields: d.fields,
        links: d.links,
        tables: parseDataServerSchema(xml),
        relations: parseDataServerRelations(xml),
      }
    })
    return { success: true as const, ...buildChecklistSql({ checklistName: checklist.name, dataservers }) }
  } catch (error) {
    return failure(error)
  }
}
