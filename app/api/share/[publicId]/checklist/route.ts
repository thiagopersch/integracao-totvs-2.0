import type { NextRequest } from "next/server"
import { z } from "zod"
import { logger } from "@/lib/logger"
import { authorizeShareRequest, shareJson } from "@/lib/share/handler"
import { signPrimaryKey, verifyPrimaryKey, type PrimaryKeyScope } from "@/lib/share/proof"
import {
  filterRow,
  linksMatchConfig,
  PRIMARY_KEY_PATTERN,
  processoScopeValues,
  relatedTablesFor,
  rowInScope,
  visibleColumns,
  type VisibleColumns,
} from "@/lib/share/checklist-projection"
import { toFieldMeta } from "@/lib/tbc-checklist-records"
import { contextValues } from "@/lib/tbc-checklist-links"
import type { ChecklistContext, ChecklistTableMeta } from "@/lib/tbc-checklist-types"
import { tbcChecklistService } from "@/services/tbc-checklist.service"
import { checklistFailure, tbcChecklistReader, type ChecklistReaderScope } from "@/services/tbc-checklist-reader.service"

const MAX_BODY_BYTES = 256 * 1024

const target = { checklistId: z.string().uuid(), processoId: z.string().uuid(), dataserverCode: z.string().min(1).max(100) }
const keyed = z.object({ primaryKey: z.string().regex(PRIMARY_KEY_PATTERN), proof: z.string().length(24) })

const bodySchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("view"),
    ...target,
    links: z
      .array(z.object({ fields: z.array(z.string().max(100)).min(1).max(10), tuples: z.array(z.array(z.string().max(100)).max(10)).max(200) }))
      .max(10)
      .optional(),
  }),
  z.object({ op: z.literal("records"), ...target, primaryKeys: z.array(keyed).min(1).max(10) }),
  z.object({
    op: z.literal("related"),
    ...target,
    tableNames: z.array(z.string().max(100)).min(1).max(60),
    parents: z.array(keyed.extend({ key: z.string().max(120) })).min(1).max(50),
  }),
])

/** Schema of a Data Server barely changes: remembered for a few minutes so the batches of one load
 *  (records, related tables) don't each cost a GetSchema against TOTVS. */
const SCHEMA_TTL_MS = 5 * 60 * 1000
const SCHEMA_CACHE_MAX = 200
const schemaCache = new Map<string, { expires: number; tables: ChecklistTableMeta[] }>()

function schemaKey(scope: ChecklistReaderScope, tbcId: string, code: string, context: ChecklistContext) {
  return [scope.organizationId, tbcId, code, context.coligate, context.branch, context.levelEducation].join("|")
}

function rememberSchema(key: string, tables: ChecklistTableMeta[]) {
  if (schemaCache.size >= SCHEMA_CACHE_MAX) schemaCache.delete(schemaCache.keys().next().value as string)
  schemaCache.set(key, { expires: Date.now() + SCHEMA_TTL_MS, tables })
}

async function schemaOf(scope: ChecklistReaderScope, tbcId: string, code: string, context: ChecklistContext) {
  const key = schemaKey(scope, tbcId, code, context)
  const hit = schemaCache.get(key)
  if (hit && hit.expires > Date.now()) return hit.tables
  const tables = (await tbcChecklistReader.schemaTables(scope, { tbcId, dataserverCode: code, context })).map(toFieldMeta)
  rememberSchema(key, tables)
  return tables
}

const notFound = () => shareJson({ error: "Not found" }, 404)

/**
 * Read-only TOTVS access of a share link's checklist. The visitor only names WHICH saved checklist,
 * processo and Data Server — the coligada/IDPS filter, the Contexto, the link columns and the
 * visible fields all come from the database; ReadRecord keys must carry the server's own proof; and
 * every row leaves narrowed to the fields the checklist validates.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const auth = await authorizeShareRequest(publicId, "CHECKLIST", { bucket: "checklist", window: 60_000, max: 180 })
  if (auth.denied) return auth.denied
  const { ctx } = auth

  const raw = await request.text()
  if (raw.length > MAX_BODY_BYTES) return shareJson({ error: "Payload too large" }, 413)
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return shareJson({ error: "Invalid body" }, 400)
  }
  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) return shareJson({ error: "Invalid body" }, 400)
  const input = parsed.data

  const scope: ChecklistReaderScope = { organizationId: ctx.organizationId, allowedClientIds: [ctx.clientId] }

  try {
    // Whitelist, all from the database: the checklist must belong to a TBC of this link's client and
    // be one of the link's; the processo and the Data Server must be saved in it.
    const checklist = await tbcChecklistService.getById(input.checklistId, ctx.organizationId, [ctx.clientId])
    if (!checklist || !ctx.config.tbcIds.includes(checklist.tbcId)) return notFound()
    if (ctx.config.checklistIds.length && !ctx.config.checklistIds.includes(checklist.id)) return notFound()
    const entry = checklist.dataservers.find((d) => d.dataserverCode === input.dataserverCode)
    const processo = checklist.processos.find((p) => p.id === input.processoId)
    if (!entry || !processo) return notFound()

    const context: ChecklistContext = { coligate: processo.codColigada, branch: processo.codFilial, levelEducation: processo.levelEducation }
    const pkValues = { CODCOLIGADA: String(processo.codColigada), IDPS: String(processo.idps) }
    const proofScope: PrimaryKeyScope = {
      linkId: ctx.linkId,
      checklistId: checklist.id,
      processoId: processo.id,
      dataserverCode: entry.dataserverCode,
    }
    const tbcId = checklist.tbcId
    const entries = checklist.dataservers

    if (input.op === "view") {
      if (!linksMatchConfig(entry, input.links)) return shareJson({ error: "Invalid links" }, 400)
      const view = await tbcChecklistReader.mainView(scope, {
        tbcId,
        dataserverCode: entry.dataserverCode,
        pkValues: contextValues(pkValues, entry.links),
        links: input.links,
        context,
      })
      if (!view.success) return shareJson(view)
      rememberSchema(schemaKey(scope, tbcId, entry.dataserverCode, context), view.tables)
      const visible = visibleColumns(entries, entry.dataserverCode, view.tables)
      const mainColumns = visible.get(view.mainTable.toLowerCase())
      return shareJson({
        ...view,
        viewRows: view.viewRows.map((row) => filterRow(row, mainColumns)),
        proofs: view.primaryKeys.map((primaryKey) => signPrimaryKey(proofScope, primaryKey)),
      })
    }

    const schema = await schemaOf(scope, tbcId, entry.dataserverCode, context)
    const mainTable = schema[0]
    if (!mainTable) return shareJson({ success: false, error: "Data Server sem tabelas.", permissionDenied: false })
    const visible: VisibleColumns = visibleColumns(entries, entry.dataserverCode, schema)
    const scopeValues = processoScopeValues(
      entry,
      pkValues,
      mainTable.fields.map((f) => f.name)
    )

    if (input.op === "records") {
      if (input.primaryKeys.some((k) => !verifyPrimaryKey(proofScope, k.primaryKey, k.proof))) return shareJson({ error: "Invalid key" }, 400)
      const result = await tbcChecklistReader.mainRecords(scope, {
        tbcId,
        dataserverCode: entry.dataserverCode,
        context,
        mainTable: mainTable.name,
        primaryKeys: input.primaryKeys.map((k) => k.primaryKey),
      })
      if (!result.success) return shareJson(result)
      const mainColumns = visible.get(mainTable.name.toLowerCase())
      return shareJson({
        success: true,
        records: result.records.map((record) =>
          record.row && !rowInScope(record.row, scopeValues)
            ? { primaryKey: record.primaryKey, row: null, error: "Registro fora do processo seletivo." }
            : { ...record, row: record.row ? filterRow(record.row, mainColumns) : null }
        ),
      })
    }

    // related
    if (input.parents.some((p) => !verifyPrimaryKey(proofScope, p.primaryKey, p.proof))) return shareJson({ error: "Invalid key" }, 400)
    const tables = relatedTablesFor(visible, schema, input.tableNames)
    if (!tables.length) {
      return shareJson({ success: false, error: "Nenhuma das tabelas pedidas está disponível neste link.", permissionDenied: false })
    }
    const result = await tbcChecklistReader.relatedTable(scope, {
      tbcId,
      dataserverCode: entry.dataserverCode,
      tables,
      parents: input.parents.map((p) => ({ key: p.key, label: "", primaryKey: p.primaryKey })),
      matchValues: scopeValues,
      context,
    })
    return shareJson(result)
  } catch (error) {
    // The detail (SOAP faults, endpoints) stays in the log; the visitor gets a generic message.
    logger.error("share checklist read failed", { linkId: ctx.linkId, error: (error as Error).message })
    const failure = checklistFailure(error)
    return shareJson({
      success: false,
      error: failure.permissionDenied ? "Sem permissão no TOTVS para este Data Server." : "Não foi possível consultar o TOTVS agora. Tente novamente em instantes.",
      permissionDenied: failure.permissionDenied,
    })
  }
}
