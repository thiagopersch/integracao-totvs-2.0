/**
 * Base de conhecimento (web totvs/{dataservers,processes,systems,dictionary,table-links,data-sources,
 * data-source-categories}). Lists use the web's cached readers, writes its Server Actions.
 */
import { NextRequest } from "next/server"
import { POST as syncRoute } from "@/app/api/data-sources/[id]/sync/route"
import {
  bulkDeleteDataSourceCategories,
  createDataSourceCategory,
  deleteDataSourceCategory,
  setDataSourceCategoryStatus,
  updateDataSourceCategory,
} from "@/actions/admin/data-source-categories"
import {
  bulkDeleteDataSources,
  createDataSource,
  deleteDataSource,
  setDataSourceStatus,
  updateDataSource,
} from "@/actions/admin/data-sources"
import {
  bulkDeleteDataservers,
  createDataserver,
  deleteDataserver,
  updateDataserver,
  validateDataserverCode,
} from "@/actions/admin/dataservers"
import { bulkDeleteProcesses, createProcess, deleteProcess, updateProcess } from "@/actions/admin/processes"
import { bulkDeleteSistemas, createSistema, deleteSistema, updateSistema } from "@/actions/admin/sistemas"
import { listAllTbcs } from "@/actions/admin/tbcs"
import {
  bulkDeleteDictionaryEntries,
  createDictionaryEntry,
  deleteDictionaryEntry,
  searchDictionaryTables,
  updateDictionaryEntry,
} from "@/actions/totvs-dictionary"
import {
  bulkDeleteTableLinks,
  createTableLink,
  deleteTableLink,
  searchTableLinkTables,
  updateTableLink,
} from "@/actions/totvs-table-links"
import { getCachedActiveDataSourceCategories, listDataSourceCategories } from "@/queries/admin/data-source-categories"
import { listDataSources } from "@/queries/admin/data-sources"
import { listDataservers } from "@/queries/admin/dataservers"
import { listProcesses } from "@/queries/admin/processes"
import { listSistemas } from "@/queries/admin/sistemas"
import { listTotvsDictionary } from "@/queries/totvs-dictionary"
import { listTotvsTableLinks } from "@/queries/totvs-table-links"
import { MobileApiError } from "@/lib/mobile-api"
import { dictionaryKey } from "@/lib/totvs-dictionary"
import { tableLinkKey } from "@/lib/totvs-table-links"
import { listParams, rpc, str, strList, type RpcModule } from "../define"

/** The web only saves a Data Server whose code a real TBC confirms (IsValidDataServer). */
async function assertValidDataserver(form: FormData) {
  const result = await validateDataserverCode(String(form.get("validationTbcId") ?? ""), String(form.get("code") ?? ""))
  if (!result.success) throw new MobileApiError(422, "VALIDATION", result.error ?? "Erro ao validar dataserver")
  if (!result.valid) throw new MobileApiError(422, "VALIDATION", "Dataserver inválido nesse TBC")
}

const tables = (result: { success: boolean; error?: string; tables: (string | { table: string; description?: string | null })[] }) => {
  if (!result.success) throw new MobileApiError(422, "VALIDATION", result.error ?? "Erro ao buscar tabelas")
  return result.tables.map((t) =>
    typeof t === "string" ? { id: t, name: t } : { id: t.table, name: t.description ? `${t.table} — ${t.description}` : t.table }
  )
}

/** The grid's filters come as strings; only the ones the reader knows go through. */
const filtersOf = (raw: unknown, keys: string[]) => {
  const params = listParams(raw)
  return { ...params, filters: Object.fromEntries(keys.map((k) => [k, params.filters?.[k] as string | undefined])) }
}

/** Create / update / delete / bulk delete of a simple registry, all with the web actions. */
function registry(
  prefix: string,
  resource: string,
  actions: {
    create: (form: FormData) => Promise<unknown>
    update: (id: string, form: FormData) => Promise<unknown>
    remove: (id: string) => Promise<unknown>
    bulkRemove: (ids: string[]) => Promise<unknown>
  }
): RpcModule {
  return {
    [`${prefix}.create`]: rpc([resource, "create"], (_ctx, form: FormData) => actions.create(form), { form: [0] }),
    [`${prefix}.update`]: rpc([resource, "update"], (_ctx, id: unknown, form: FormData) => actions.update(str(id), form), { form: [1] }),
    [`${prefix}.delete`]: rpc([resource, "delete"], (_ctx, id: unknown) => actions.remove(str(id))),
    [`${prefix}.bulkDelete`]: rpc([resource, "delete"], (_ctx, ids: unknown) => actions.bulkRemove(strList(ids))),
  }
}

export const catalog: RpcModule = {
  ...registry("dataservers", "dataservers", {
    create: async (form) => {
      await assertValidDataserver(form)
      return createDataserver(form)
    },
    update: async (id, form) => {
      await assertValidDataserver(form)
      return updateDataserver(id, form)
    },
    remove: deleteDataserver,
    bulkRemove: bulkDeleteDataservers,
  }),
  "dataservers.list": rpc(["dataservers", "read"], (ctx, params: unknown) => listDataservers(listParams(params), ctx.organizationId)),
  "dataservers.tbcOptions": rpc(["dataservers", "read"], async () => (await listAllTbcs()).map((t) => ({ id: t.id, name: t.name }))),
  "dataservers.validate": rpc(["dataservers", "create"], async (_ctx, input: unknown) => {
    const { validationTbcId, code } = (input ?? {}) as { validationTbcId?: unknown; code?: unknown }
    const form = new FormData()
    form.set("validationTbcId", str(validationTbcId))
    form.set("code", str(code))
    await assertValidDataserver(form)
    return { valid: true }
  }),

  ...registry("processes", "processes", { create: createProcess, update: updateProcess, remove: deleteProcess, bulkRemove: bulkDeleteProcesses }),
  "processes.list": rpc(["processes", "read"], (ctx, params: unknown) => listProcesses(listParams(params), ctx.organizationId)),

  ...registry("sistemas", "sistemas", { create: createSistema, update: updateSistema, remove: deleteSistema, bulkRemove: bulkDeleteSistemas }),
  "sistemas.list": rpc(["sistemas", "read"], (ctx, params: unknown) => listSistemas(listParams(params), ctx.organizationId)),

  ...registry("dataSources", "data_sources", {
    create: createDataSource,
    update: updateDataSource,
    remove: deleteDataSource,
    bulkRemove: bulkDeleteDataSources,
  }),
  "dataSources.list": rpc(["data_sources", "read"], (ctx, params: unknown) =>
    listDataSources(filtersOf(params, ["status", "categoryId", "syncStatus"]), ctx.organizationId)
  ),
  "dataSources.categoryOptions": rpc(["data_sources", "read"], async (ctx) =>
    (await getCachedActiveDataSourceCategories(ctx.organizationId)).map((c) => ({ id: c.id, name: c.name }))
  ),
  "dataSources.setStatus": rpc(["data_sources", "update"], (_ctx, id: unknown, status: unknown) => setDataSourceStatus(str(id), status === true)),
  "dataSources.sync": rpc(["data_sources", "update"], async (_ctx, id: unknown) => {
    const response = await syncRoute(new NextRequest("http://internal/api/data-sources/sync", { method: "POST" }), {
      params: Promise.resolve({ id: str(id) }),
    })
    const result = (await response.json()) as { success?: boolean; web?: boolean; pageCount?: number; error?: string }
    if (!response.ok || !result.success) throw new MobileApiError(422, "SYNC_ERROR", result.error ?? "Falha ao sincronizar")
    return { web: !!result.web, pageCount: result.pageCount ?? 0 }
  }),

  ...registry("dataSourceCategories", "data_source_categories", {
    create: createDataSourceCategory,
    update: updateDataSourceCategory,
    remove: deleteDataSourceCategory,
    bulkRemove: bulkDeleteDataSourceCategories,
  }),
  "dataSourceCategories.list": rpc(["data_source_categories", "read"], (ctx, params: unknown) =>
    listDataSourceCategories(listParams(params), ctx.organizationId)
  ),
  "dataSourceCategories.setStatus": rpc(["data_source_categories", "update"], (_ctx, id: unknown, status: unknown) =>
    setDataSourceCategoryStatus(str(id), status === true)
  ),

  // Dictionary and relationships are global tables whose rows are identified by their own values.
  ...registry("dictionary", "totvs_dictionary", {
    create: createDictionaryEntry,
    update: updateDictionaryEntry,
    remove: deleteDictionaryEntry,
    bulkRemove: bulkDeleteDictionaryEntries,
  }),
  "dictionary.list": rpc(["totvs_dictionary", "read"], async (_ctx, params: unknown) => {
    const { data, meta } = await listTotvsDictionary(filtersOf(params, ["table", "tablesOnly"]))
    return { data: data.map((row) => ({ ...row, id: dictionaryKey(row) })), meta }
  }),
  "dictionary.tables": rpc(["totvs_dictionary", "read"], async (_ctx, search: unknown) => tables(await searchDictionaryTables(str(search)))),

  ...registry("tableLinks", "totvs_table_links", {
    create: createTableLink,
    update: updateTableLink,
    remove: deleteTableLink,
    bulkRemove: bulkDeleteTableLinks,
  }),
  "tableLinks.list": rpc(["totvs_table_links", "read"], async (_ctx, params: unknown) => {
    const { data, meta } = await listTotvsTableLinks(filtersOf(params, ["masterTable", "childTable"]))
    return { data: data.map((row) => ({ ...row, id: tableLinkKey(row) })), meta }
  }),
  "tableLinks.tables": rpc(["totvs_table_links", "read"], async (_ctx, search: unknown) => tables(await searchTableLinkTables(str(search)))),
}
