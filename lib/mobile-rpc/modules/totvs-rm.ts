import { MobileApiError } from "@/lib/mobile-api"
import {
  getBackupContent,
  getLatestBackupForCode,
  listBackupHistoryForCode,
  listBackupsForRun,
  restoreBackupsForRun,
  restoreLatestBackupsForFilter,
  restoreSingleBackup,
} from "@/actions/admin/backups"
import { createBackupFromFilter, importStandardSentencesToTbc } from "@/actions/admin/filters"
import { listBackupRunsForFilter, listLatestBackupsForFilter } from "@/queries/admin/backups"
import { getFilterByIdWithRelations } from "@/queries/admin/filters"
import {
  bulkDeleteTbcs,
  createTbc,
  deleteTbc,
  listAllTbcs,
  setTbcStatus,
  testTbcConnection,
  testTbcConnectionById,
  updateTbc,
} from "@/actions/admin/tbcs"
import {
  bulkDeleteSentences,
  createSentence,
  deleteSentence,
  setSentenceStatus,
  updateSentence,
} from "@/actions/admin/sentences"
import {
  bulkDeleteSentenceCategories,
  createSentenceCategory,
  deleteSentenceCategory,
  listAllSentenceCategories,
  setSentenceCategoryStatus,
  updateSentenceCategory,
} from "@/actions/admin/sentence-categories"
import {
  bulkDeleteFilters,
  createFilter,
  deleteFilter,
  listDistinctSentenceCodes,
  setFilterStatus,
  updateFilter,
} from "@/actions/admin/filters"
import { listActiveClientsWithTbc, listAllClients } from "@/actions/admin/clients"
import { listAllSistemas } from "@/actions/admin/sistemas"
import { tbcLinkWarning } from "@/lib/url-safety"
import { listTbcs } from "@/queries/admin/tbcs"
import { listSentences } from "@/queries/admin/sentences"
import { listSentenceCategories } from "@/queries/admin/sentence-categories"
import { listFilters } from "@/queries/admin/filters"
import { listParams, rpc, str, strList, type RpcModule } from "../define"

/** TOTVS RM › TBCs, sentenças, categorias and backup filters — same reads as app/(dashboard)/totvs/*. */
export const totvsRm: RpcModule = {
  // The link warning is computed here: the app doesn't carry the web's URL rules.
  "tbcs.list": rpc(["tbcs", "read"], async (ctx, params: unknown) => {
    const result = await listTbcs(listParams(params), ctx.organizationId, ctx.allowedClientIds)
    return { ...result, data: result.data.map((tbc) => ({ ...tbc, warning: tbcLinkWarning(tbc.link) })) }
  }),
  "tbcs.clientOptions": rpc(["tbcs", "read"], () => listAllClients()),
  "tbcs.filterClients": rpc(["tbcs", "read"], () => listActiveClientsWithTbc()),
  "tbcs.create": rpc(["tbcs", "create"], (_ctx, form: FormData) => createTbc(form), { form: [0] }),
  "tbcs.update": rpc(["tbcs", "update"], (_ctx, id: unknown, form: FormData) => updateTbc(str(id), form), {
    form: [1],
  }),
  "tbcs.setStatus": rpc(["tbcs", "update"], (_ctx, id: unknown, status: unknown) =>
    setTbcStatus(str(id), status === true)
  ),
  "tbcs.delete": rpc(["tbcs", "delete"], (_ctx, id: unknown) => deleteTbc(str(id))),
  "tbcs.bulkDelete": rpc(["tbcs", "delete"], (_ctx, ids: unknown) => bulkDeleteTbcs(strList(ids))),
  // Sends a typed link + password from the server: only who can register a TBC (the action checks it too).
  "tbcs.test": rpc(
    { anyOf: [["tbcs", "create"], ["tbcs", "update"]] },
    (_ctx, form: FormData) => testTbcConnection(form),
    { form: [0] }
  ),
  "tbcs.testById": rpc(["tbcs", "read"], (_ctx, id: unknown) => testTbcConnectionById(str(id))),

  "sentences.list": rpc(["sentences", "read"], (ctx, params: unknown) =>
    listSentences(listParams(params), ctx.organizationId)
  ),
  "sentences.categoryOptions": rpc(["sentences", "read"], () => listAllSentenceCategories()),
  "sentences.create": rpc(["sentences", "create"], (_ctx, form: FormData) => createSentence(form), { form: [0] }),
  "sentences.update": rpc(["sentences", "update"], (_ctx, id: unknown, form: FormData) => updateSentence(str(id), form), {
    form: [1],
  }),
  "sentences.setStatus": rpc(["sentences", "update"], (_ctx, id: unknown, status: unknown) =>
    setSentenceStatus(str(id), status === true)
  ),
  "sentences.delete": rpc(["sentences", "delete"], (_ctx, id: unknown) => deleteSentence(str(id))),
  "sentences.bulkDelete": rpc(["sentences", "delete"], (_ctx, ids: unknown) => bulkDeleteSentences(strList(ids))),

  "sentenceCategories.list": rpc(["sentence_categories", "read"], (ctx, params: unknown) =>
    listSentenceCategories(listParams(params), ctx.organizationId)
  ),
  "sentenceCategories.create": rpc(
    ["sentence_categories", "create"],
    (_ctx, form: FormData) => createSentenceCategory(form),
    { form: [0] }
  ),
  "sentenceCategories.update": rpc(
    ["sentence_categories", "update"],
    (_ctx, id: unknown, form: FormData) => updateSentenceCategory(str(id), form),
    { form: [1] }
  ),
  "sentenceCategories.setStatus": rpc(["sentence_categories", "update"], (_ctx, id: unknown, status: unknown) =>
    setSentenceCategoryStatus(str(id), status === true)
  ),
  "sentenceCategories.delete": rpc(["sentence_categories", "delete"], (_ctx, id: unknown) =>
    deleteSentenceCategory(str(id))
  ),
  "sentenceCategories.bulkDelete": rpc(["sentence_categories", "delete"], (_ctx, ids: unknown) =>
    bulkDeleteSentenceCategories(strList(ids))
  ),

  "filters.list": rpc(["filters", "read"], (ctx, params: unknown) =>
    listFilters(listParams(params), ctx.organizationId, ctx.allowedClientIds)
  ),
  "filters.clientOptions": rpc(["filters", "read"], () => listAllClients()),
  "filters.filterClients": rpc(["filters", "read"], () => listActiveClientsWithTbc()),
  "filters.tbcOptions": rpc(["filters", "read"], () => listAllTbcs()),
  "filters.systemOptions": rpc(["filters", "read"], () => listAllSistemas()),
  "filters.categoryOptions": rpc(["filters", "read"], () => listAllSentenceCategories()),
  "filters.coligadaOptions": rpc(["filters", "read"], async () =>
    (await listDistinctSentenceCodes()).codigosColigada.map((code) => ({ id: code, name: code }))
  ),
  "filters.sistemaCodeOptions": rpc(["filters", "read"], async () =>
    (await listDistinctSentenceCodes()).codigosSistema.map((code) => ({ id: code, name: code }))
  ),
  "filters.create": rpc(["filters", "create"], (_ctx, form: FormData) => createFilter(form), { form: [0] }),
  "filters.update": rpc(["filters", "update"], (_ctx, id: unknown, form: FormData) => updateFilter(str(id), form), {
    form: [1],
  }),
  "filters.setStatus": rpc(["filters", "update"], (_ctx, id: unknown, status: unknown) =>
    setFilterStatus(str(id), status === true)
  ),
  "filters.delete": rpc(["filters", "delete"], (_ctx, id: unknown) => deleteFilter(str(id))),
  "filters.bulkDelete": rpc(["filters", "delete"], (_ctx, ids: unknown) => bulkDeleteFilters(strList(ids))),

  // Backups of one filter (web totvs/backups/[filterId]).
  "backups.screen": rpc(["backups", "read"], async (ctx, filterId: unknown) => {
    const filter = await getFilterByIdWithRelations(str(filterId), ctx.organizationId, ctx.allowedClientIds)
    if (!filter) throw new MobileApiError(404, "NOT_FOUND", "Filtro para backup não encontrado.")
    return {
      id: filter.id,
      filter: filter.filter,
      tbcId: filter.tbcId,
      client: filter.client?.name ?? "",
      tbc: filter.tbc?.name ?? "",
    }
  }),
  "backups.latest": rpc(["backups", "read"], (ctx, params: unknown, filterId: unknown) =>
    listLatestBackupsForFilter(str(filterId), listParams(params), ctx.organizationId, ctx.allowedClientIds)
  ),
  "backups.runs": rpc(["backups", "read"], (ctx, params: unknown, filterId: unknown) =>
    listBackupRunsForFilter(str(filterId), listParams(params), ctx.organizationId, ctx.allowedClientIds)
  ),
  "backups.history": rpc(["backups", "read"], (_ctx, filterId: unknown, code: unknown) =>
    listBackupHistoryForCode(str(filterId), str(code))
  ),
  "backups.latestByCode": rpc(["backups", "read"], (_ctx, filterId: unknown, code: unknown) =>
    getLatestBackupForCode(str(filterId), str(code))
  ),
  "backups.runSentences": rpc(["backups", "read"], (_ctx, runId: unknown) => listBackupsForRun(str(runId))),
  "backups.content": rpc(["backups", "read"], (_ctx, id: unknown) => getBackupContent(str(id))),
  "backups.tbcOptions": rpc(["backups", "restore"], () => listAllTbcs()),
  "backups.categoryOptions": rpc(["backups", "create"], () => listAllSentenceCategories()),
  "backups.generate": rpc(["backups", "create"], (_ctx, filterId: unknown, categoryId: unknown) =>
    createBackupFromFilter(str(filterId), str(categoryId) || undefined)
  ),
  // The password is the user's own, checked (and rate limited) inside each restore action.
  "backups.restore": rpc(["backups", "restore"], (_ctx, scope: unknown, targetTbcId: unknown, password: unknown) => {
    const { type, id } = (scope ?? {}) as { type?: unknown; id?: unknown }
    const run =
      type === "filter-latest" ? restoreLatestBackupsForFilter : type === "run" ? restoreBackupsForRun : restoreSingleBackup
    if (type !== "filter-latest" && type !== "run" && type !== "single") {
      throw new MobileApiError(422, "VALIDATION", "Escopo de restauração inválido.")
    }
    return run(str(id), str(targetTbcId), str(password))
  }),
  "backups.importOptions": rpc(["filters", "update"], async () => ({
    tbcs: await listAllTbcs(),
    categories: await listAllSentenceCategories(),
  })),
  "backups.importSentences": rpc(["filters", "update"], (_ctx, tbcId: unknown, categoryId: unknown) =>
    importStandardSentencesToTbc(str(tbcId), str(categoryId))
  ),
}
