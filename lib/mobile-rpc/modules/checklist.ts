/**
 * TOTVS RM › TBCs › Checklist. The web screen orchestrates the load in the browser with the pure
 * helpers of lib/tbc-checklist-*; here the same helpers run on the server and the app only renders
 * the result (one call per Data Server, in the checklist's order, so it can show progress).
 */
import {
  fetchChecklistMainRecords,
  fetchChecklistMainView,
  fetchChecklistRelatedTable,
  fetchDataserverSchema,
  fetchDataserverSchemas,
  generateChecklistSql,
  searchProcessosSeletivos,
} from "@/actions/integrations/tbc-checklist"
import {
  addTbcChecklistProcessos,
  createTbcChecklist,
  deleteTbcChecklist,
  importTbcChecklistStructure,
  listTbcChecklistImportSources,
  removeTbcChecklistDataserver,
  removeTbcChecklistProcesso,
  renameTbcChecklist,
  reorderTbcChecklistDataservers,
  saveTbcChecklistDataserverFields,
  saveTbcChecklistDataserverLinks,
  saveTbcChecklistListing,
} from "@/actions/integrations/tbc-checklist-templates"
import { listAllDataservers } from "@/actions/admin/dataservers"
import { getTbcById } from "@/queries/admin/tbcs"
import { listTbcChecklists } from "@/queries/admin/tbc-checklists"
import { buildTableResult, assembleMainTable, type ChecklistMainRecord } from "@/lib/tbc-checklist-records"
import { buildPickerTabs, checklistSelection, filterLayoutTabs, filterSelectedFields, hasSelectedField } from "@/lib/tbc-checklist-selection"
import { formatFieldValue } from "@/lib/tbc-checklist-field-rules"
import { isConfiguredValue } from "@/lib/tbc-checklist-values"
import { buildLayoutTabs, CHECKLIST_LAYOUTS, type LayoutSection } from "@/lib/tbc-checklist-layouts"
import { contextValues, linkableParents, linkTuples, newOrderProblems, orderProblems, suggestLinkFields } from "@/lib/tbc-checklist-links"
import type { ChecklistContext, ChecklistRecord, ChecklistTableResult } from "@/lib/tbc-checklist-types"
import { MobileApiError } from "@/lib/mobile-api"
import { rpc, str, strList, type RpcContext, type RpcModule } from "../define"

const READ = ["tbc_checklist", "read"] as const
const WRITE = ["tbcs", "update"] as const
/** Long / binary values are shared as a file by the app instead of printed. */
const MAX_INLINE_VALUE_LENGTH = 300
const RECORDS_PER_BATCH = 4

async function checklistOf(ctx: RpcContext, tbcId: string, checklistId: string) {
  const list = await listTbcChecklists(tbcId, ctx.organizationId, ctx.allowedClientIds)
  const checklist = list.find((c) => c.id === checklistId)
  if (!checklist) throw new MobileApiError(404, "NOT_FOUND", "Checklist não encontrado.")
  return checklist
}

function renderField(field: ChecklistRecord["fields"][number]) {
  const raw = field.valor.trim()
  const binary = field.type === "base64Binary"
  const long = binary || raw.length > MAX_INLINE_VALUE_LENGTH
  return {
    name: field.name,
    caption: field.caption,
    ok: field.configurado,
    on: isConfiguredValue(field.valor),
    value: !raw ? "" : long ? "" : formatFieldValue(field),
    file: raw && long ? { binary, content: raw } : undefined,
  }
}

/** A table's records as the screen shows them: only the checklist's fields, values formatted. */
function renderResult(result: ChecklistTableResult, selection: ReadonlySet<string>, section?: LayoutSection) {
  const rowLabel = section?.rowLabel
  return {
    table: result.table,
    empty: result.empty,
    labelled: !!rowLabel,
    records: result.records.map((record) => {
      const raw = (name: string) => record.fields.find((f) => f.name.toUpperCase() === name.toUpperCase())?.valor.trim() ?? ""
      const name = rowLabel ? raw(rowLabel.name) : ""
      const id = rowLabel ? raw(rowLabel.id) : ""
      // The visibility matrix reads its own flag columns, so it gets every field.
      const fields = section?.view === "fieldMatrix" ? record.fields : filterSelectedFields(record.fields, selection)
      return {
        key: record.key,
        label: name ? (id ? `${name} (ID ${id})` : name) : record.label,
        fields: fields.map(renderField),
      }
    }),
  }
}

/** Tabs of one Data Server: the RM screen's layout when there is one, else one per selected table. */
function renderTabs(code: string, tables: Parameters<typeof buildLayoutTabs>[1], mainTable: string, selection: ReadonlySet<string>) {
  const layout = CHECKLIST_LAYOUTS[code]
  if (layout) {
    return {
      layout: true,
      tabs: filterLayoutTabs(buildLayoutTabs(layout, tables, mainTable), selection).map((tab) => ({
        name: tab.name,
        sections: tab.sections.map((s) => ({ table: s.table, title: s.title, fields: s.fields, view: s.view })),
      })),
    }
  }
  return {
    layout: false,
    tabs: tables
      .filter((t) => hasSelectedField(selection, t.name))
      .map((t) => ({ name: t.name, sections: [{ table: t.name, title: undefined, fields: undefined, view: undefined }] })),
  }
}

type ParentData = { code: string; name: string; mainResult: ChecklistTableResult; truncated: boolean }

/** Loads one Data Server of the checklist for a saved processo (view → records in batches). */
async function loadDataserver(
  ctx: RpcContext,
  input: { tbcId: string; checklistId: string; processoId: string; code: string; parents?: ParentData[] }
) {
  const checklist = await checklistOf(ctx, input.tbcId, input.checklistId)
  const entry = checklist.dataservers.find((d) => d.dataserverCode === input.code)
  const processo = checklist.processos.find((p) => p.id === input.processoId)
  if (!entry || !processo) throw new MobileApiError(404, "NOT_FOUND", "Item do checklist não encontrado.")
  const context: ChecklistContext = {
    coligate: processo.codColigada,
    branch: processo.codFilial,
    levelEducation: processo.levelEducation,
  }
  const pkValues = contextValues(
    { CODCOLIGADA: String(processo.codColigada), IDPS: String(processo.idps) },
    entry.links
  )
  const linked = entry.links.map((link) => ({ link, parent: input.parents?.find((p) => p.code === link.parentCode) }))
  if (linked.some((l) => !l.parent)) return { success: false as const, error: "Um Data Server vinculado não carregou." }

  const view = await fetchChecklistMainView({
    tbcId: input.tbcId,
    dataserverCode: input.code,
    pkValues,
    links: entry.links.length
      ? linked.map(({ link, parent }) => ({
          fields: link.fields.map((f) => f.child),
          tuples: linkTuples(parent!.mainResult, link.fields.map((f) => f.parent)),
        }))
      : undefined,
    context,
  })
  if (!view.success) return view
  const meta = view.tables.find((t) => t.name === view.mainTable) ?? view.tables[0]

  let mainResult: ChecklistTableResult
  let parents: { key: string; label: string; primaryKey: string; error?: string }[] = []
  if (!view.primaryKeys.length) {
    mainResult = buildTableResult(meta, view.viewRows)
  } else {
    const records: ChecklistMainRecord[] = []
    for (let start = 0; start < view.primaryKeys.length; start += RECORDS_PER_BATCH) {
      const batch = await fetchChecklistMainRecords({
        tbcId: input.tbcId,
        dataserverCode: input.code,
        context,
        mainTable: view.mainTable,
        primaryKeys: view.primaryKeys.slice(start, start + RECORDS_PER_BATCH),
      })
      if (!batch.success) return batch
      records.push(...batch.records)
    }
    const assembled = assembleMainTable(meta, view.viewRows, records)
    mainResult = assembled.mainResult
    parents = assembled.parents
  }

  const selection = checklistSelection(entry.fields, view.tables)
  return {
    success: true as const,
    data: {
      code: input.code,
      context,
      mainTable: view.mainTable,
      matchValues: view.appliedFilter,
      tables: view.tables,
      parents,
      truncated: view.truncated,
      // Kept by the app and sent back to filter the Data Servers linked to this one.
      mainResult,
      main: renderResult(mainResult, selection),
      view: renderTabs(input.code, view.tables, view.mainTable, selection),
      linkedBy: linked.map(({ link, parent }) => ({
        parentName: parent!.name,
        fields: link.fields,
        parentTruncated: parent!.truncated,
      })),
    },
  }
}

/** Child tables of the tab just opened, for one parent row (or all of them). */
async function loadRelated(
  ctx: RpcContext,
  input: {
    tbcId: string
    checklistId: string
    code: string
    tables: Parameters<typeof fetchChecklistRelatedTable>[0]["tables"]
    parents: Parameters<typeof fetchChecklistRelatedTable>[0]["parents"]
    matchValues: Record<string, string>
    context: ChecklistContext
  }
) {
  const checklist = await checklistOf(ctx, input.tbcId, input.checklistId)
  const entry = checklist.dataservers.find((d) => d.dataserverCode === input.code)
  if (!entry) throw new MobileApiError(404, "NOT_FOUND", "Item do checklist não encontrado.")
  const result = await fetchChecklistRelatedTable({
    tbcId: input.tbcId,
    dataserverCode: input.code,
    tables: input.tables,
    parents: input.parents,
    matchValues: input.matchValues,
    context: input.context,
  })
  if (!result.success) return result
  const selection = checklistSelection(entry.fields, input.tables)
  const sections = (CHECKLIST_LAYOUTS[input.code] ?? []).flatMap((tab) => tab.sections)
  return {
    success: true as const,
    groups: result.groups.map((group) => ({
      parentKey: group.parentKey,
      results: Object.fromEntries(
        Object.entries(group.results).map(([table, value]) => [
          table,
          renderResult(value, selection, sections.find((s) => s.table === table)),
        ])
      ),
    })),
  }
}

export const checklist: RpcModule = {
  "checklist.screen": rpc(READ, async (ctx, tbcId: unknown) => {
    const [tbc, dataservers, checklists] = await Promise.all([
      getTbcById(str(tbcId), ctx.organizationId, ctx.allowedClientIds),
      listAllDataservers(),
      listTbcChecklists(str(tbcId), ctx.organizationId, ctx.allowedClientIds),
    ])
    if (!tbc) throw new MobileApiError(404, "NOT_FOUND", "TBC não encontrado.")
    return {
      tbc: { id: tbc.id, name: tbc.name, user: tbc.user, client: tbc.client?.name ?? null },
      dataservers: dataservers.map((d) => ({ code: d.code, name: d.name })),
      checklists: checklists.map((c) => ({ ...c, orderProblems: orderProblems(c.dataservers) })),
    }
  }),

  "checklist.create": rpc(WRITE, (_ctx, tbcId: unknown, name: unknown) => createTbcChecklist(str(tbcId), str(name))),
  "checklist.rename": rpc(WRITE, (_ctx, id: unknown, name: unknown) => renameTbcChecklist(str(id), str(name))),
  "checklist.delete": rpc(WRITE, (_ctx, id: unknown) => deleteTbcChecklist(str(id))),
  "checklist.saveListing": rpc(WRITE, (_ctx, id: unknown, input: unknown) => saveTbcChecklistListing(str(id), input)),
  "checklist.saveFields": rpc(WRITE, (_ctx, id: unknown, input: unknown) =>
    saveTbcChecklistDataserverFields(str(id), input)
  ),
  "checklist.saveLinks": rpc(WRITE, (_ctx, id: unknown, input: unknown) =>
    saveTbcChecklistDataserverLinks(str(id), input)
  ),
  // Moving a Data Server before the one it is linked to is refused, as the web list does.
  "checklist.reorder": rpc(WRITE, async (ctx, tbcId: unknown, id: unknown, codes: unknown) => {
    const current = await checklistOf(ctx, str(tbcId), str(id))
    const next = strList(codes).flatMap((code) => current.dataservers.find((d) => d.dataserverCode === code) ?? [])
    const [problem] = newOrderProblems(current.dataservers, next)
    if (problem) {
      return { success: false, error: `"${problem.child}" está vinculado a "${problem.parent}" e precisa vir depois.` }
    }
    return reorderTbcChecklistDataservers(str(id), { dataserverCodes: strList(codes) })
  }),
  "checklist.removeDataserver": rpc(WRITE, (_ctx, id: unknown, code: unknown) =>
    removeTbcChecklistDataserver(str(id), str(code))
  ),
  "checklist.addProcessos": rpc(WRITE, (_ctx, id: unknown, input: unknown) => addTbcChecklistProcessos(str(id), input)),
  "checklist.removeProcesso": rpc(WRITE, (_ctx, id: unknown, processoId: unknown) =>
    removeTbcChecklistProcesso(str(id), str(processoId))
  ),
  "checklist.importSources": rpc(READ, (_ctx, id: unknown) => listTbcChecklistImportSources(str(id))),
  "checklist.import": rpc(WRITE, (_ctx, id: unknown, input: unknown) => importTbcChecklistStructure(str(id), input)),

  // Tables and fields of a Data Server, already arranged in the field picker's tabs.
  "checklist.schema": rpc(READ, async (_ctx, input: unknown) => {
    const value = input as Parameters<typeof fetchDataserverSchema>[0]
    const result = await fetchDataserverSchema(value)
    if (!result.success) return result
    return { success: true, tabs: buildPickerTabs(value.dataserverCode, result.tables) }
  }),
  // What the links dialog needs: the possible parents, main-table columns and a suggestion.
  "checklist.linkSetup": rpc(READ, async (ctx, tbcId: unknown, checklistId: unknown, code: unknown, context: unknown) => {
    const current = await checklistOf(ctx, str(tbcId), str(checklistId))
    const codes = linkableParents(current.dataservers, str(code))
    const schemas = await fetchDataserverSchemas({
      tbcId: str(tbcId),
      dataserverCodes: [str(code), ...codes],
      context: context as ChecklistContext | undefined,
    })
    const failed = Object.values(schemas).find((r) => !r.success)
    if (failed && !failed.success) return { success: false, error: failed.error }
    const main = (c: string) => {
      const result = schemas[c]
      return result?.success ? result.tables[0] : undefined
    }
    const columns = (c: string) => (main(c)?.fields ?? []).map((f) => ({ name: f.name, caption: f.caption || f.name }))
    const child = main(str(code))
    return {
      success: true,
      childFields: columns(str(code)),
      parents: codes.map((parentCode) => ({
        code: parentCode,
        fields: columns(parentCode),
        suggestion: main(parentCode) && child ? suggestLinkFields(main(parentCode)!, child) : [],
      })),
    }
  }),
  "checklist.search": rpc(READ, (_ctx, input: unknown) =>
    searchProcessosSeletivos(input as Parameters<typeof searchProcessosSeletivos>[0])
  ),
  "checklist.sql": rpc(READ, (_ctx, input: unknown) =>
    generateChecklistSql(input as Parameters<typeof generateChecklistSql>[0])
  ),
  "checklist.load": rpc(READ, (ctx, input: unknown) => loadDataserver(ctx, input as Parameters<typeof loadDataserver>[1])),
  "checklist.related": rpc(READ, (ctx, input: unknown) => loadRelated(ctx, input as Parameters<typeof loadRelated>[1])),
}
