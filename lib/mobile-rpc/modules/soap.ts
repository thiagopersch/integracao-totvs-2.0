import { getRequestContext } from "@/lib/tenant"
/**
 * TOTVS RM › SOAP. The builder keeps only the form in the app; request XML, envelope and response
 * parsing are composed here. Execution and the sentence lookup call the web's own route handlers.
 */
import { NextRequest } from "next/server"
import { POST as executeRoute } from "@/app/api/soap/execute/route"
import { securitySettingsService } from "@/services/security-settings.service"
import { POST as lookupSentenceRoute } from "@/app/api/soap/consulta-sql/lookup-sentence/route"
import { listAllClients, listActiveClientsWithTbc } from "@/actions/admin/clients"
import { listAllDataservers } from "@/actions/admin/dataservers"
import { listAllProcesses } from "@/actions/admin/processes"
import { listAllSistemas } from "@/actions/admin/sistemas"
import { listAllTbcs } from "@/actions/admin/tbcs"
import {
  createSoapFavorite,
  deleteSoapFavorite,
  deleteSoapTemplate,
  listSoapFavorites,
  listSoapSavedCalls,
  listSoapTemplates,
  saveSoapTemplate,
  toggleSoapFavorite,
  updateSoapFavorite,
  updateSoapTemplate,
  type SoapSavedCallInput,
} from "@/actions/soap"
import {
  createSoapEndpointMethod,
  createSoapEndpointType,
  deleteSoapEndpointMethod,
  deleteSoapEndpointType,
  updateSoapEndpointMethod,
  updateSoapEndpointType,
} from "@/actions/admin/soap-endpoints"
import {
  listAllSoapEndpointTypes,
  listSoapEndpointFilterOptions,
  listSoapEndpointMethods,
  listSoapEndpointTypes,
} from "@/queries/admin/soap-endpoints"
import { MobileApiError } from "@/lib/mobile-api"
import { buildMethodTemplateXml, ENTITY_NAME_TAG, XML_PARAM_TAG, XML_PARAM_WRAP_METHODS } from "@/lib/soap/builder-templates"
import { buildRecordGroups } from "@/lib/soap/record-groups"
import { savedCallClientId } from "@/lib/soap/saved-call-client"
import { buildPkFiltro } from "@/lib/tbc-checklist-filtro"
import { fieldInputKind } from "@/utils/soap-field-input"
import { jsonToXml, safeFormatXmlDeep, xmlToJson } from "@/utils/xml"
import { listXmlLeafGroups, setXmlLeafValue } from "@/utils/xml-fields"
import { buildSoapEnvelope, escapeXml, METHOD_OPERATION, soapUrl, soapUrlPort } from "@/utils/soap-envelope"
import {
  buildSaveRecordXml,
  parseDataServerRootName,
  parseDataServerSchema,
  parseProcessSchema,
  parseReadViewResult,
  type DataTable,
  type SchemaTable,
} from "@/utils/soap-schema"
import { listParams, rpc, str, type RpcModule } from "../define"

const RUN = ["soap", "execute"] as const
const MANAGE = ["soap_endpoints", "manage"] as const

const filterValues = async (key: "types" | "suffixes" | "methods") =>
  (await listSoapEndpointFilterOptions())[key].map((value) => ({ id: value, name: value }))
const MAX_TEXT = 1_500_000
const MAX_ROWS = 300

/** The builder's form, as the app sends it. */
export type SoapState = {
  typeId: string
  methodId: string
  dataserverCode: string
  processCode: string
  sistemaCode: string
  tbcId: string
  context: { coligate: number | null; branch: number | null; levelEducation: number | null; codSystem: string; user: string }
  timeout: number
  sql: { codColigada: string; codSentenca: string; parameters: string; context: string }
  /** Guided parameters, filled after `soap.schema`. */
  mainTable?: string
  readViewPk?: Record<string, string>
  pkFields?: string[]
  pkValues?: Record<string, string>
  tables?: SchemaTable[]
  rootName?: string
  record?: Record<string, Record<string, string>>
  processXml?: string
  leafEdits?: { path: number[]; value: string }[]
  /** XML typed by the user in "Ver requisição" (replaces the composed one). */
  manualXml?: string | null
  /** JSON typed instead of the XML (web "JSON" tab). */
  manualJson?: string | null
}

async function resolve(state: SoapState) {
  const types = await listAllSoapEndpointTypes()
  const type = types.find((t) => t.id === state.typeId)
  const method = type?.methods.find((m) => m.id === state.methodId)?.method
  if (!type || !method) throw new MobileApiError(422, "VALIDATION", "Selecione o tipo de endpoint e o método.")
  return { types, type, method: method as string }
}

const operationOf = (method: string) => METHOD_OPERATION[method as keyof typeof METHOD_OPERATION] ?? method
const entityOf = (state: SoapState, type: string) =>
  type === "dataserver" ? state.dataserverCode : type === "process" ? state.processCode : ""
const isConsultaSql = (type: string, method: string) =>
  type === "consulta" && (method === "REALIZARCONSULTASQL" || method === "REALIZARCONSULTASQLCONTEXTO")

/** The content of the web's request box. */
function requestXml(state: SoapState, type: string, method: string): string {
  if (typeof state.manualJson === "string") {
    try {
      return jsonToXml(JSON.parse(state.manualJson))
    } catch {
      throw new MobileApiError(422, "VALIDATION", "O JSON da requisição é inválido.")
    }
  }
  if (typeof state.manualXml === "string") return state.manualXml
  const operation = operationOf(method)
  const entity = entityOf(state, type)
  if (isConsultaSql(type, method)) {
    const { codColigada, codSentenca, parameters, context } = state.sql
    const extra = method === "REALIZARCONSULTASQLCONTEXTO" ? `\n  <context>${escapeXml(context)}</context>` : ""
    return `<${operation}>\n  <codSentenca>${escapeXml(codSentenca)}</codSentenca>\n  <codColigada>${escapeXml(codColigada)}</codColigada>\n  <codSistema>${escapeXml(state.sistemaCode)}</codSistema>\n  <parameters>${escapeXml(parameters)}</parameters>${extra}\n</${operation}>`
  }
  if ((type === "dataserver" || type === "process") && method === "READVIEW" && state.mainTable !== undefined) {
    const tag = ENTITY_NAME_TAG[type] ?? "DataServerName"
    const filtro = buildPkFiltro(state.mainTable, state.readViewPk ?? {})
    return `<ReadView>\n  <${tag}>${escapeXml(entity)}</${tag}>\n  <Filtro>${escapeXml(filtro)}</Filtro>\n</ReadView>`
  }
  if (type === "dataserver" && (method === "READRECORD" || method === "DELETERECORDBYKEY") && state.pkFields?.length) {
    const values = state.pkValues ?? {}
    const filled = state.pkFields.some((f) => (values[f] ?? "") !== "")
    const key = state.pkFields.map((f) => (filled ? (values[f] ?? "") : f)).join(";")
    return `<${operation}>\n  <DataServerName>${escapeXml(entity)}</DataServerName>\n  <PrimaryKey>${escapeXml(key)}</PrimaryKey>\n</${operation}>`
  }
  if (XML_PARAM_WRAP_METHODS.has(method)) {
    if (type === "process") {
      return (state.leafEdits ?? []).reduce((xml, e) => setXmlLeafValue(xml, e.path, e.value), state.processXml ?? "")
    }
    const record = state.record ?? {}
    return Object.keys(record).length ? buildSaveRecordXml(state.tables ?? [], record, state.rootName ?? "NewDataSet") : ""
  }
  return buildMethodTemplateXml(method, type, entity)
}

/** What goes on the wire: the payload methods get the entity name + CDATA wrapper. */
function finalXml(state: SoapState, type: string, method: string, xml: string): string {
  if (!XML_PARAM_WRAP_METHODS.has(method)) return xml
  const tag = ENTITY_NAME_TAG[type]
  const param = XML_PARAM_TAG[method]
  if (!tag || !param) return xml
  const operation = operationOf(method)
  return `<${operation}>\n  <${tag}>${escapeXml(entityOf(state, type))}</${tag}>\n  <${param}><![CDATA[${xml}]]></${param}>\n</${operation}>`
}

const contextOf = (state: SoapState) => ({
  coligate: state.context.coligate ?? undefined,
  branch: state.context.branch ?? undefined,
  levelEducation: state.context.levelEducation ?? undefined,
  codSystem: state.context.codSystem,
  user: state.context.user,
})

type ExecuteResult = { duration: number; status: number; xmlResponse: string; jsonResponse: Record<string, unknown> | null }

/** Calls a web route handler with a JSON body; it authorizes from the current request's headers. */
async function callRoute<T>(handler: (request: NextRequest) => Promise<Response>, body: unknown): Promise<T> {
  const response = await handler(
    new NextRequest("http://internal/api/soap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  )
  const data = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new MobileApiError(422, "SOAP_ERROR", data.error || "Falha na chamada ao TOTVS.")
  return data
}

const execute = (state: SoapState, methodId: string, xml: string) =>
  callRoute<ExecuteResult>(executeRoute, {
    endpointTypeId: state.typeId,
    methodId,
    tbcId: state.tbcId,
    xml,
    context: contextOf(state),
    timeout: state.timeout,
  })

const limitRows = (tables: DataTable[]) =>
  tables.map((t) => ({ name: t.name, columns: t.columns, total: t.rows.length, rows: t.rows.slice(0, MAX_ROWS) }))

/** A JSON value shown as a table when the response has no known shape (web `renderTable`). */
function genericTable(json: Record<string, unknown> | null) {
  const entries = json && typeof json === "object" ? Object.entries(json) : []
  if (!entries.length) return []
  const first = entries[0][1]
  if (Array.isArray(first)) {
    const columns = Object.keys((first[0] as object) ?? {})
    const rows = (first as Record<string, unknown>[]).map((r) => Object.fromEntries(columns.map((c) => [c, String(r[c] ?? "")])))
    return limitRows([{ name: entries[0][0], columns, rows }])
  }
  const row = Object.fromEntries(entries.map(([k, v]) => [k, typeof v === "object" && v ? JSON.stringify(v) : String(v ?? "")]))
  return limitRows([{ name: "Resposta", columns: Object.keys(row), rows: [row] }])
}

const withClient = <T extends { context?: unknown }>(rows: T[]) =>
  rows.map((row) => ({ ...row, clientId: savedCallClientId(row.context) }))

export const soap: RpcModule = {
  "soap.screen": rpc(RUN, async () => {
    const [types, tbcs, clients, sistemas, dataservers, processes, saved] = await Promise.all([
      listAllSoapEndpointTypes(),
      listAllTbcs(),
      listActiveClientsWithTbc(),
      listAllSistemas(),
      listAllDataservers(),
      listAllProcesses(),
      listSoapSavedCalls(),
    ])
    const { soapConfirmWrites } = await securitySettingsService.get((await getRequestContext()).organizationId)
    return {
      confirmWrites: soapConfirmWrites,
      types: types.map((t) => ({
        id: t.id,
        type: t.type,
        label: t.label,
        suffix: t.suffix,
        methods: t.methods.map((m) => ({ id: m.id, method: m.method, label: m.label })),
      })),
      tbcs: tbcs.map((t) => ({ id: t.id, name: t.name, user: t.user, client: t.client ? { id: t.client.id, name: t.client.name } : null })),
      clients: clients.map((c) => ({ id: c.id, name: c.name })),
      sistemas: sistemas.map((s) => ({ id: s.id, code: s.code, internalName: s.internalName })),
      dataservers: dataservers.map((d) => ({ id: d.id, code: d.code, name: d.name })),
      processes: processes.map((p) => ({ id: p.id, code: p.code, name: p.name })),
      favorites: saved.favorites,
      templates: saved.templates,
    }
  }),

  /** GetSchema of the chosen entity, turned into the guided parameters of the method. */
  "soap.schema": rpc(RUN, async (_ctx, input: unknown) => {
    const state = input as SoapState
    const { type, method } = await resolve(state)
    const schemaMethod = type.methods.find((m) => m.method === "GETSCHEMA" || m.method === "GETSCHEMA2")
    if (!schemaMethod) {
      throw new MobileApiError(422, "VALIDATION", "Este tipo de endpoint não tem um método GetSchema cadastrado.")
    }
    const entity = entityOf(state, type.type)
    if (!entity) throw new MobileApiError(422, "VALIDATION", "Selecione a entidade.")
    const result = await execute(state, schemaMethod.id, buildMethodTemplateXml(schemaMethod.method, type.type, entity))
    if (type.type === "process" && method !== "READVIEW") {
      const xml = safeFormatXmlDeep(result.xmlResponse)
      const leafGroups = listXmlLeafGroups(xml).map((g) => ({
        ...g,
        fields: g.fields.map((f) => ({ ...f, input: fieldInputKind({ type: f.type }) })),
      }))
      return { kind: "process" as const, processXml: xml, leafGroups }
    }
    const tables = parseDataServerSchema(result.xmlResponse)
    const main = tables[0]
    if (!main) throw new MobileApiError(422, "VALIDATION", "Não foi possível interpretar o schema do dataserver.")
    const pk = main.fields.filter((f) => f.isPrimaryKey).map((f) => ({ name: f.name, caption: f.caption || f.name }))
    if (method === "READVIEW" || method === "READRECORD" || method === "DELETERECORDBYKEY") {
      return {
        kind: "pk" as const,
        mainTable: main.name,
        pk,
        tableNames: tables.map((t) => t.name),
        tables: method === "READRECORD" ? tables : [],
      }
    }
    const groups = buildRecordGroups(entity, tables, (table, f) => ({
      key: `${table}.${f.name}`,
      name: f.name,
      label: f.caption && f.caption !== "-" ? f.caption : f.name,
      meta: { type: f.type, maxLength: f.maxLength, defaultValue: f.defaultValue, caption: f.caption },
      value: "",
      onChange: () => {},
      isPrimaryKey: f.isPrimaryKey,
      required: f.required,
      readOnly: f.readOnly,
    }))
    return {
      kind: "record" as const,
      tables,
      rootName: parseDataServerRootName(result.xmlResponse),
      // Plain data for the app: each field with its input kind (the web's SoapTypedInput rules).
      groups: groups.map((group) => ({
        key: group.key,
        title: group.title,
        blocks: group.blocks.map((block) => ({
          title: block.title,
          fields: block.fields.map(({ key, name, label, meta, isPrimaryKey, required, readOnly }) => {
            const dot = key.indexOf(".")
            return { table: key.slice(0, dot), name, label, input: fieldInputKind(meta), isPrimaryKey, required, readOnly }
          }),
        })),
      })),
    }
  }),

  "soap.compose": rpc(RUN, async (ctx, input: unknown) => {
    const state = input as SoapState
    const { type, method } = await resolve(state)
    const xml = requestXml(state, type.type, method)
    const tbcs = await listAllTbcs()
    const tbc = tbcs.find((t) => t.id === state.tbcId)
    let json = ""
    try {
      json = JSON.stringify(xmlToJson(xml), null, 2)
    } catch {
      /* XML being edited may not parse yet */
    }
    return {
      xml,
      json,
      envelope: safeFormatXmlDeep(buildSoapEnvelope(finalXml(state, type.type, method, xml), contextOf(state))),
      url: tbc ? soapUrl(tbc, type.suffix, soapUrlPort(type.suffix, method)) : "",
    }
  }),

  "soap.execute": rpc(RUN, async (_ctx, input: unknown) => {
    const state = input as SoapState
    const { type, method } = await resolve(state)
    const xml = requestXml(state, type.type, method)
    if (XML_PARAM_WRAP_METHODS.has(method) && type.type === "dataserver" && !xml.trim()) {
      throw new MobileApiError(422, "VALIDATION", "Preencha ao menos um campo antes de executar.")
    }
    const result = await execute(state, state.methodId, finalXml(state, type.type, method, xml))

    let schema: SchemaTable[] | null = null
    let data: DataTable[] | null = null
    let warning: string | null = null
    const isSql = isConsultaSql(type.type, method)
    if ((method === "GETSCHEMA" || method === "GETSCHEMA2") && (type.type === "dataserver" || type.type === "process")) {
      schema = type.type === "process" ? parseProcessSchema(result.xmlResponse) : parseDataServerSchema(result.xmlResponse)
    } else if (method === "READVIEW" || method === "READRECORD" || isSql) {
      data = parseReadViewResult(result.xmlResponse)
      if (!data.length) {
        warning = isSql
          ? "Nenhum dado retornado. Verifique o codSentenca/codColigada/codSistema informados e os parâmetros da sentença SQL."
          : "Nenhum dado retornado. Verifique se você possui permissão para este dataserver/registro ou se os dados informados realmente existem."
      } else if (method === "READRECORD" && state.tables?.length) {
        const found = new Set(data.map((t) => t.name))
        data = [...data, ...state.tables.filter((t) => !found.has(t.name)).map((t) => ({ name: t.name, columns: [], rows: [] }))]
      }
    }
    const formatted = safeFormatXmlDeep(result.xmlResponse)
    const json = JSON.stringify(result.jsonResponse, null, 2) ?? ""
    return {
      duration: result.duration,
      status: result.status,
      warning,
      xml: formatted.slice(0, MAX_TEXT),
      json: json.slice(0, MAX_TEXT),
      truncated: formatted.length > MAX_TEXT,
      schema,
      showPrimaryKey: type.type === "dataserver",
      tables: data ? limitRows(data) : schema ? null : genericTable(result.jsonResponse),
    }
  }),

  "soap.lookupSentence": rpc(RUN, (_ctx, input: unknown) => callRoute(lookupSentenceRoute, input)),

  "soap.toggleFavorite": rpc(RUN, (_ctx, input: unknown) => toggleSoapFavorite(input as SoapSavedCallInput)),
  "soap.createFavorite": rpc(RUN, (_ctx, input: unknown) => createSoapFavorite(input as SoapSavedCallInput)),
  "soap.updateFavorite": rpc(RUN, (_ctx, id: unknown, input: unknown) => updateSoapFavorite(str(id), input as SoapSavedCallInput)),
  "soap.saveTemplate": rpc(RUN, (_ctx, input: unknown) => saveSoapTemplate(input as SoapSavedCallInput)),
  "soap.updateTemplate": rpc(RUN, (_ctx, id: unknown, input: unknown) => updateSoapTemplate(str(id), input as SoapSavedCallInput)),

  "soap.favorites": rpc(["soap_favorites", "read"], async () => ({
    items: withClient(await listSoapFavorites()),
    clients: (await listAllClients()).map((c) => ({ id: c.id, name: c.name })),
  })),
  "soap.templates": rpc(["soap_templates", "read"], async () => ({
    items: withClient(await listSoapTemplates()),
    clients: (await listAllClients()).map((c) => ({ id: c.id, name: c.name })),
  })),
  "soap.deleteFavorite": rpc(["soap_favorites", "read"], (_ctx, id: unknown) => deleteSoapFavorite(str(id))),
  "soap.deleteTemplate": rpc(["soap_templates", "read"], (_ctx, id: unknown) => deleteSoapTemplate(str(id))),

  "soapEndpoints.types": rpc(MANAGE, (_ctx, params: unknown) => listSoapEndpointTypes(listParams(params))),
  "soapEndpoints.typeOptions": rpc(MANAGE, () => filterValues("types")),
  "soapEndpoints.suffixOptions": rpc(MANAGE, () => filterValues("suffixes")),
  "soapEndpoints.methodOptions": rpc(MANAGE, () => filterValues("methods")),
  "soapEndpoints.createType": rpc(MANAGE, (_ctx, form: FormData) => createSoapEndpointType(form), { form: [0] }),
  "soapEndpoints.updateType": rpc(MANAGE, (_ctx, id: unknown, form: FormData) => updateSoapEndpointType(str(id), form), { form: [1] }),
  "soapEndpoints.deleteType": rpc(MANAGE, (_ctx, id: unknown) => deleteSoapEndpointType(str(id))),
  "soapEndpoints.methods": rpc(MANAGE, (_ctx, params: unknown, typeId: unknown) => listSoapEndpointMethods(str(typeId), listParams(params))),
  "soapEndpoints.createMethod": rpc(MANAGE, (_ctx, form: FormData) => createSoapEndpointMethod(form), { form: [0] }),
  "soapEndpoints.updateMethod": rpc(MANAGE, (_ctx, id: unknown, form: FormData) => updateSoapEndpointMethod(str(id), form), { form: [1] }),
  "soapEndpoints.deleteMethod": rpc(MANAGE, (_ctx, id: unknown) => deleteSoapEndpointMethod(str(id))),
}
