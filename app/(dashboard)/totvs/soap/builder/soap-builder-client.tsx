"use client"

import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { isSoapWriteMethod } from "@/lib/soap/write-methods"
import { PendingRegion } from "@/components/shared/pending-region"
import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Combobox } from "@/components/ui/combobox"
import { ClientSelect } from "@/components/shared/client-select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { CodeEditor } from "@/components/shared/code-editor"
import { SoapSchemaView } from "@/components/shared/soap-schema-view"
import { SoapDataTableView } from "@/components/shared/soap-data-table-view"
import { SchemaRecordFields, XmlLeafFields } from "@/components/shared/soap-request-fields"
import { PrimaryKeyInputs } from "@/components/tbc-checklist/primary-key-inputs"
import {
  Play,
  Copy,
  Download,
  Loader2,
  Code2,
  FileJson,
  Table2,
  Globe,
  ListChecks,
  TriangleAlert,
  Search,
  CircleCheck,
  CircleX,
  FileSpreadsheet,
  Terminal,
} from "lucide-react"
import { toast } from "@/lib/toast"
import { isHttpError, postJson } from "@/lib/http"
import { xmlToJson, jsonToXml, safeFormatXmlDeep } from "@/utils/xml"
import { buildSoapEnvelope, escapeXml, METHOD_OPERATION, soapUrl, soapUrlPort, soapAction } from "@/utils/soap-envelope"
import {
  buildSaveRecordXml,
  parseDataServerRootName,
  parseDataServerSchema,
  parseProcessSchema,
  parseReadViewResult,
  isSendableField,
  type DataTable,
  type SchemaTable,
} from "@/utils/soap-schema"
import { formatDuration } from "@/utils/format"
import { soapCurl, tablesAsSheet } from "@/lib/soap-curl"
import { exportRowsAsXlsx } from "@/lib/table-export"
import { SoapSavedCallsBar } from "@/components/shared/soap-saved-calls-bar"
import type { SoapBuilderSnapshot, SoapSavedCall } from "@/types/soap"
import { useRouter, useSearchParams } from "next/navigation"
import { useSoapStore } from "@/store/soap.store"
import { buildPkFiltro, parsePkFiltro } from "@/lib/tbc-checklist-filtro"
import { getProcessPrimaryKey, listXmlLeafGroups, setXmlLeafValue, xmlLeafValue } from "@/utils/xml-fields"
import { SoapPrimaryKeyFields } from "@/components/shared/soap-primary-key-fields"
import {
  buildMethodTemplateXml,
  ENTITY_NAME_TAG,
  XML_PARAM_TAG,
  XML_PARAM_WRAP_METHODS,
} from "@/lib/soap/builder-templates"
import { Field, FieldLabel } from "@/components/ui/field"

type EndpointMethod = {
  id: string
  method: string
  label: string
  active: boolean
}

type EndpointType = {
  id: string
  type: string
  label: string
  suffix: string
  active: boolean
  methods: EndpointMethod[]
}

type TbcOption = {
  id: string
  name: string
  link: string
  user: string
  notRequiredLicense: boolean
  client: { id: string; name: string } | null
}

type ClientOption = { id: string; name: string; color: string }
type SistemaOption = { id: string; code: string; internalName: string; externalName: string }
type DataserverOption = { id: string; code: string; name: string }
type ProcessOption = { id: string; code: string; name: string }

interface SoapBuilderClientProps {
  initialEndpointTypes: EndpointType[]
  initialTbcs: TbcOption[]
  initialClients: ClientOption[]
  initialSistemas: SistemaOption[]
  initialDataservers: DataserverOption[]
  initialProcesses: ProcessOption[]
  savedFavorites: SoapSavedCall[]
  savedTemplates: SoapSavedCall[]
  confirmWrites: boolean
}

export function SoapBuilderClient({
  initialEndpointTypes,
  initialTbcs,
  initialClients,
  initialSistemas,
  initialDataservers,
  initialProcesses,
  savedFavorites,
  savedTemplates,
  confirmWrites,
}: SoapBuilderClientProps) {
  const endpointTypes = initialEndpointTypes
  const tbcs = initialTbcs
  const clients = initialClients
  const sistemas = initialSistemas
  const dataservers = initialDataservers
  const processes = initialProcesses

  const selectedTypeId = useSoapStore((state) => state.selectedTypeId)
  const setSelectedTypeId = useSoapStore((state) => state.setSelectedTypeId)
  const selectedMethodId = useSoapStore((state) => state.selectedMethodId)
  const setSelectedMethodId = useSoapStore((state) => state.setSelectedMethodId)
  const selectedSistemaId = useSoapStore((state) => state.selectedSistemaId)
  const setSelectedSistemaId = useSoapStore((state) => state.setSelectedSistemaId)
  const selectedClientId = useSoapStore((state) => state.selectedClientId)
  const setSelectedClientId = useSoapStore((state) => state.setSelectedClientId)
  const selectedTbcId = useSoapStore((state) => state.selectedTbcId)
  const setSelectedTbcId = useSoapStore((state) => state.setSelectedTbcId)
  const selectedDataserverId = useSoapStore((state) => state.selectedDataserverId)
  const setSelectedDataserverId = useSoapStore((state) => state.setSelectedDataserverId)
  const selectedProcessId = useSoapStore((state) => state.selectedProcessId)
  const setSelectedProcessId = useSoapStore((state) => state.setSelectedProcessId)
  const xmlContent = useSoapStore((state) => state.xmlContent)
  const setXmlContent = useSoapStore((state) => state.setXmlContent)
  const jsonContent = useSoapStore((state) => state.jsonContent)
  const setJsonContent = useSoapStore((state) => state.setJsonContent)
  const activeTab = useSoapStore((state) => state.activeTab)
  const setActiveTab = useSoapStore((state) => state.setActiveTab)
  const response = useSoapStore((state) => state.response)
  const setResponse = useSoapStore((state) => state.setResponse)
  const error = useSoapStore((state) => state.error)
  const setError = useSoapStore((state) => state.setError)
  const context = useSoapStore((state) => state.context)
  const setContext = useSoapStore((state) => state.setContext)
  const timeout = useSoapStore((state) => state.timeout)
  const setTimeout_ = useSoapStore((state) => state.setTimeout)

  const [loading, setLoading] = useState(false)
  const [requestDialogOpen, setRequestDialogOpen] = useState(false)
  const [confirmingWrite, setConfirmingWrite] = useState(false)
  const [responseTab, setResponseTab] = useState("xml")
  const [schemaTables, setSchemaTables] = useState<SchemaTable[] | null>(null)
  const [schemaSourceType, setSchemaSourceType] = useState<"dataserver" | "process" | null>(null)
  const [dataTables, setDataTables] = useState<DataTable[] | null>(null)
  // Set when a ReadRecord/ReadView call succeeds (200, no SOAP fault) but comes back with no data
  // at all — TOTVS's own documented behavior for a denied/nonexistent read, distinct from a real
  // fault (which already surfaces via `error`/toast in the catch block below).
  const [noDataWarning, setNoDataWarning] = useState<string | null>(null)
  // Bumped whenever the request XML/JSON is set programmatically (type/method change, schema
  // fetch) — used as CodeEditor's resetKey so the box actually refreshes to show it; left alone
  // while the user types, so their own edits never get stomped by a remount.
  const [requestVersion, setRequestVersion] = useState(0)
  const [responseVersion, setResponseVersion] = useState(0)

  // Guided-parameter state — an automatic GetSchema call feeds the ones below whenever the
  // selected method can't be filled in from just the entity code: ExecuteWithXmlParams(Async)
  // and SaveRecord/DeleteRecord need the entity's own field values (loaded straight into the
  // request box), ReadRecord/DeleteRecordByKey need its primary-key column names.
  const [guidedParamsLoading, setGuidedParamsLoading] = useState(false)
  const [guidedParamsLoadedFor, setGuidedParamsLoadedFor] = useState<string | null>(null)
  const [schemaFailedKey, setSchemaFailedKey] = useState<string | null>(null)
  const [schemaRetry, setSchemaRetry] = useState(0)
  const schemaInFlightRef = useRef<string | null>(null)
  // XML of a favorite/template just opened: GetSchema fills the fields from it instead of replacing it.
  const savedXmlRef = useRef<string | null>(null)
  // ReadView's Filtro is built from one input per primary-key field of the main table (see
  // handleReadViewPkChange) instead of a hand-written SQL condition.
  const [readViewPkValues, setReadViewPkValues] = useState<Record<string, string>>({})
  // SaveRecord/DeleteRecord field values per Data Server table — the request XML is rebuilt from
  // these (buildSaveRecordXml) on every edit in the "Campos" tab of the response card.
  const [recordValues, setRecordValues] = useState<Record<string, Record<string, string>>>({})
  const [datasetRootName, setDatasetRootName] = useState("NewDataSet")
  const [primaryKeyFields, setPrimaryKeyFields] = useState<{ name: string; caption: string }[]>([])
  const [primaryKeyValues, setPrimaryKeyValues] = useState<Record<string, string>>({})
  // RealizarConsultaSQL(Contexto) guided params — codSistema is never typed here, it's always the
  // code of whatever's selected in the "Sistema TOTVS" select above (see handleSelectSistema).
  const [sqlCodColigada, setSqlCodColigada] = useState("")
  const [sqlCodSentenca, setSqlCodSentenca] = useState("")
  const [sqlParameters, setSqlParameters] = useState("")
  const [sqlContext, setSqlContext] = useState("")
  // "Buscar sentença" — looks the sentence up live in TOTVS RM (GlbConsSqlData) and, when found,
  // parses its SQL text for `:PARAM` references so one text field per parameter can replace the
  // free-text Parâmetros box. null = not searched yet (keep the manual fallback field).
  const [sentenceLookupLoading, setSentenceLookupLoading] = useState(false)
  const [sentenceFound, setSentenceFound] = useState<boolean | null>(null)
  const [sentenceParams, setSentenceParams] = useState<string[]>([])
  const [sentenceParamValues, setSentenceParamValues] = useState<Record<string, string>>({})
  // Every table the dataserver's own schema declares (not just the main one) — cached from the
  // same GetSchema call ReadRecord/DeleteRecordByKey already run for the primary key, and reused
  // to flag a ReadRecord result table that came back with no rows at all (see handleExecute).
  const [dataserverSchemaTables, setDataserverSchemaTables] = useState<SchemaTable[] | null>(null)

  const selectedType = endpointTypes.find((t) => t.id === selectedTypeId)
  const methods = selectedType?.methods ?? []
  const tbcsForClient = selectedClientId ? tbcs.filter((t) => t.client?.id === selectedClientId) : tbcs
  const selectedTbc = tbcs.find((t) => t.id === selectedTbcId)
  const selectedMethodObj = methods.find((m) => m.id === selectedMethodId)
  const selectedMethod = selectedMethodObj?.method
  const selectedDataserverCode = dataservers.find((d) => d.id === selectedDataserverId)?.code ?? ""
  const selectedProcessCode = processes.find((p) => p.id === selectedProcessId)?.code ?? ""
  const fullUrl = (() => {
    if (!selectedTbc || !selectedType) return ""
    const wsFolder = selectedType.suffix
    // Same rules as soapService.dispatch.
    return soapUrl(selectedTbc, wsFolder, soapUrlPort(wsFolder, selectedMethod ?? ""))
  })()

  const isReadViewMethod =
    (selectedType?.type === "dataserver" || selectedType?.type === "process") && selectedMethod === "READVIEW"
  const isDataserverPkMethod =
    selectedType?.type === "dataserver" && (selectedMethod === "READRECORD" || selectedMethod === "DELETERECORDBYKEY")
  const isXmlParamMethod = XML_PARAM_WRAP_METHODS.has(selectedMethod ?? "")
  const isConsultaSqlMethod =
    selectedType?.type === "consulta" &&
    (selectedMethod === "REALIZARCONSULTASQL" || selectedMethod === "REALIZARCONSULTASQLCONTEXTO")
  const isConsultaSqlContextoMethod = isConsultaSqlMethod && selectedMethod === "REALIZARCONSULTASQLCONTEXTO"
  const selectedSistemaCode = sistemas.find((s) => s.id === selectedSistemaId)?.code ?? ""
  // Executar stays disabled for Consulta SQL until coligada/sentença/sistema are filled — and,
  // when the searched sentence declares parameters, until every one of them has a value too (no
  // partial fill allowed here, unlike the free-text fallback field used before a search).
  const consultaSqlMissingRequired =
    isConsultaSqlMethod &&
    (!sqlCodColigada.trim() ||
      !sqlCodSentenca.trim() ||
      !selectedSistemaCode ||
      // A pure-space value counts as filled (a real value TOTVS may expect) — only an actual empty
      // string blocks execution here.
      (sentenceParams.length > 0 && sentenceParams.some((p) => (sentenceParamValues[p] ?? "") === "")))
  // Both the process ExecuteWithXmlParams(Async) flow and the dataserver SaveRecord/DeleteRecord
  // flow need one automatic GetSchema round-trip before the request can be filled in or sent.
  // ReadView also gets one, purely informational — it identifies which table(s) the dataserver's
  // filter condition actually runs against, without touching the Filtro/request XML itself.
  const needsGuidedSchema = isXmlParamMethod || isDataserverPkMethod || isReadViewMethod
  const guidedEntityId = selectedType?.type === "process" ? selectedProcessId : selectedDataserverId
  // Coligada/filial/nível start empty and are typed by the user; codSystem/user come from the
  // Sistema TOTVS/TBC selects. GetSchema (and the context-driven auto execute) only run once all
  // five are filled.
  const contextComplete =
    context.coligate !== null &&
    context.branch !== null &&
    context.levelEducation !== null &&
    context.codSystem.trim() !== "" &&
    context.user.trim() !== ""
  // What's actually sent — empty fields are left out of the <Contexto> string entirely.
  const requestContext = useMemo(
    () => ({
      coligate: context.coligate ?? undefined,
      branch: context.branch ?? undefined,
      levelEducation: context.levelEducation ?? undefined,
      codSystem: context.codSystem,
      user: context.user,
    }),
    [context]
  )
  const guidedParamsKey = needsGuidedSchema
    ? `${selectedType?.type}:${selectedMethod}:${guidedEntityId}:${selectedTbcId}`
    : null
  const guidedParamsPending = needsGuidedSchema && (guidedParamsLoading || guidedParamsLoadedFor !== guidedParamsKey)
  const schemaFailed = guidedParamsPending && !guidedParamsLoading && schemaFailedKey === guidedParamsKey
  // Read from the request XML itself, so a key typed by hand in "Ver requisição" also counts.
  const primaryKeyMissing =
    isDataserverPkMethod &&
    primaryKeyFields.length > 0 &&
    (() => {
      const parts = xmlLeafValue(xmlContent, "PrimaryKey").split(";")
      return primaryKeyFields.some((f, i) => !parts[i] || parts[i] === f.name)
    })()
  const recordKeyTables =
    isXmlParamMethod && selectedType?.type === "dataserver" && !guidedParamsPending
      ? (dataserverSchemaTables ?? []).filter((t) => t.fields.some((f) => f.isPrimaryKey))
      : []
  const hasProcessFields = isXmlParamMethod && selectedType?.type === "process" && !guidedParamsPending
  const processKey = hasProcessFields ? getProcessPrimaryKey(xmlContent) : null

  /** ExecuteWithXmlParams(Async)/SaveRecord/DeleteRecord hold only their inner payload XML in the
   *  request box (see `XML_PARAM_WRAP_METHODS` above) — this applies the real
   *  `<ProcessServerName>`/`<DataServerName>` + CDATA wrapper TOTVS actually expects, both for the
   *  "XML Completo" preview and for what `handleExecute` sends on the wire, so the two never
   *  diverge. */
  const buildFinalRequestXml = useCallback((): string => {
    if (!isXmlParamMethod || !selectedMethod) return xmlContent
    const operation = METHOD_OPERATION[selectedMethod as keyof typeof METHOD_OPERATION] ?? selectedMethod
    const paramTag = XML_PARAM_TAG[selectedMethod]
    const nameTag = ENTITY_NAME_TAG[selectedType?.type ?? ""]
    const entityCode = selectedType?.type === "process" ? selectedProcessCode : selectedDataserverCode
    if (!nameTag || !paramTag) return xmlContent
    return `<${operation}>\n  <${nameTag}>${escapeXml(entityCode)}</${nameTag}>\n  <${paramTag}><![CDATA[${xmlContent}]]></${paramTag}>\n</${operation}>`
  }, [isXmlParamMethod, selectedMethod, selectedType?.type, selectedProcessCode, selectedDataserverCode, xmlContent])

  /** Live preview of the exact envelope that will be sent — same shape `soapService.dispatch` builds and logs to history, kept in sync as the method, TBC, XML body or context fields change. */
  const fullEnvelope = useMemo(
    () => safeFormatXmlDeep(buildSoapEnvelope(buildFinalRequestXml(), requestContext)),
    [buildFinalRequestXml, requestContext]
  )

  /** Programmatic updates (type/method switch, schema fetch) — bumps requestVersion so the
   *  still-mounted CodeEditor actually remounts and shows the new content. */
  function setRequestXml(newXml: string) {
    setXmlContent(newXml)
    try {
      setJsonContent(JSON.stringify(xmlToJson(newXml), null, 2))
    } catch {
      /* empty */
    }
    setRequestVersion((v) => v + 1)
  }

  /** User typing in the XML editor — must NOT bump requestVersion, or every keystroke remounts
   *  the editor and resets the cursor. */
  function handleXmlChange(newXml: string) {
    setXmlContent(newXml)
    try {
      setJsonContent(JSON.stringify(xmlToJson(newXml), null, 2))
    } catch {
      /* empty */
    }
  }

  /** Every guided-params handler below fully rebuilds its slice of state on selection change,
   *  same convention as the request XML itself — so a stale Filtro/primary-key value from a
   *  previous dataserver/method never leaks into the next one. */
  function resetGuidedParams() {
    setGuidedParamsLoadedFor(null)
    setSchemaFailedKey(null)
    savedXmlRef.current = null
    setReadViewPkValues({})
    setRecordValues({})
    setDatasetRootName("NewDataSet")
    setResponseTab((tab) => (tab === "fields" ? "xml" : tab))
    setPrimaryKeyFields([])
    setPrimaryKeyValues({})
    setDataserverSchemaTables(null)
    setSqlCodColigada("")
    setSqlCodSentenca("")
    setSqlParameters("")
    setSqlContext("")
    setSentenceFound(null)
    setSentenceParams([])
    setSentenceParamValues({})
  }

  /** Rebuilds the RealizarConsultaSQL(Contexto) request XML from the guided fields — codSistema is
   *  always read from the "Sistema TOTVS" select (never typed here), per TOTVS's own param list. */
  function buildConsultaSqlXml(
    method: string,
    values: { codColigada: string; codSentenca: string; parameters: string; context: string }
  ): string {
    const operation = METHOD_OPERATION[method as keyof typeof METHOD_OPERATION] ?? method
    const contextPart =
      method === "REALIZARCONSULTASQLCONTEXTO" ? `\n  <context>${escapeXml(values.context)}</context>` : ""
    return `<${operation}>\n  <codSentenca>${escapeXml(values.codSentenca)}</codSentenca>\n  <codColigada>${escapeXml(values.codColigada)}</codColigada>\n  <codSistema>${escapeXml(selectedSistemaCode)}</codSistema>\n  <parameters>${escapeXml(values.parameters)}</parameters>${contextPart}\n</${operation}>`
  }

  function handleSqlFieldChange(field: "codColigada" | "codSentenca" | "parameters" | "context", value: string) {
    const next = {
      codColigada: field === "codColigada" ? value : sqlCodColigada,
      codSentenca: field === "codSentenca" ? value : sqlCodSentenca,
      parameters: field === "parameters" ? value : sqlParameters,
      context: field === "context" ? value : sqlContext,
    }
    if (field === "codColigada") setSqlCodColigada(value)
    if (field === "codSentenca") setSqlCodSentenca(value)
    if (field === "parameters") setSqlParameters(value)
    if (field === "context") setSqlContext(value)
    // Coligada/sentença identify WHICH sentence a previous search found — changing either one
    // invalidates that result, so a stale set of parameter fields never lingers for a different
    // sentence. Editing "parameters"/"context" directly doesn't change that identity.
    if (field === "codColigada" || field === "codSentenca") {
      setSentenceFound(null)
      setSentenceParams([])
      setSentenceParamValues({})
    }
    if (selectedMethod) setRequestXml(buildConsultaSqlXml(selectedMethod, next))
  }

  /** Looks the sentence up live in TOTVS RM and, when found, parses its SQL text for `:PARAM`
   *  references — each becomes its own text field (see render below), replacing the free-text
   *  Parâmetros box. Not all parameters are required, so an empty field is simply omitted when the
   *  combined "parameters" string is built in handleSentenceParamValueChange. */
  async function handleSearchSentence() {
    if (!sqlCodColigada.trim() || !sqlCodSentenca.trim() || !selectedSistemaCode) {
      toast.error("Preencha coligada, código da sentença e Sistema TOTVS antes de buscar")
      return
    }
    if (!selectedTbcId) {
      toast.error("Selecione o TBC antes de buscar a sentença")
      return
    }
    setSentenceLookupLoading(true)
    setSentenceFound(null)
    setSentenceParams([])
    setSentenceParamValues({})
    try {
      const res = await postJson("/api/soap/consulta-sql/lookup-sentence", {
        tbcId: selectedTbcId,
        codColigada: sqlCodColigada,
        codSistema: selectedSistemaCode,
        codSentenca: sqlCodSentenca,
        context: requestContext,
      })
      if (!res.data.found) {
        setSentenceFound(false)
        toast.error("Sentença não encontrada no TOTVS RM para os códigos informados")
        return
      }
      setSentenceFound(true)
      const params: string[] = res.data.parameters ?? []
      setSentenceParams(params)
      setSentenceParamValues(Object.fromEntries(params.map((p) => [p, ""])))
      if (params.length === 0) {
        handleSqlFieldChangeParametersOnly("")
        toast.success("Sentença encontrada — esta sentença não possui parâmetros")
      } else {
        toast.success(`Sentença encontrada — ${params.length} parâmetro(s) identificado(s)`)
      }
    } catch (err) {
      setSentenceFound(false)
      toast.error(isHttpError(err) ? err.response?.data?.error || err.message : (err as Error).message)
    } finally {
      setSentenceLookupLoading(false)
    }
  }

  /** Same XML rebuild as handleSqlFieldChange("parameters", …) without the sentence-identity reset
   *  above — used right after a search completes, when clearing the parameters field is a
   *  consequence of the search itself, not a user edit that should invalidate it again. */
  function handleSqlFieldChangeParametersOnly(value: string) {
    setSqlParameters(value)
    if (selectedMethod) {
      setRequestXml(
        buildConsultaSqlXml(selectedMethod, {
          codColigada: sqlCodColigada,
          codSentenca: sqlCodSentenca,
          parameters: value,
          context: sqlContext,
        })
      )
    }
  }

  /** One text field per `:PARAM` found in the sentence's SQL — same fields, same order every
   *  render (sentenceParams is fixed once the search resolves). Only params with a non-empty value
   *  are joined into the final "KEY=value;KEY2=value2" string TOTVS expects, since not every
   *  parameter a sentence declares is actually required to run it. */
  function handleSentenceParamValueChange(paramName: string, value: string) {
    const nextValues = { ...sentenceParamValues, [paramName]: value }
    setSentenceParamValues(nextValues)
    // A pure-space value is a legitimate parameter value for TOTVS, not "empty" — only an actual
    // empty string means the user hasn't filled this optional/required field in yet, so this
    // checks raw length rather than trimming (trimming would silently drop a real " " value).
    const combined = sentenceParams
      .filter((p) => (nextValues[p] ?? "") !== "")
      .map((p) => `${p}=${nextValues[p]}`)
      .join(";")
    handleSqlFieldChangeParametersOnly(combined)
  }

  function handleSelectType(type: EndpointType) {
    setSelectedTypeId(type.id)
    // Entity selection (Dataserver/Processo) is scoped to the previous type — reset both so a
    // stale code from "dataserver" never gets injected into a "process" (or other) template.
    setSelectedDataserverId("")
    setSelectedProcessId("")
    resetGuidedParams()
    const firstMethod = type.methods[0]
    if (!firstMethod) {
      setSelectedMethodId("")
      return
    }
    setSelectedMethodId(firstMethod.id)
    if (
      type.type === "consulta" &&
      (firstMethod.method === "REALIZARCONSULTASQL" || firstMethod.method === "REALIZARCONSULTASQLCONTEXTO")
    ) {
      setRequestXml(
        buildConsultaSqlXml(firstMethod.method, { codColigada: "", codSentenca: "", parameters: "", context: "" })
      )
    } else {
      setRequestXml(buildMethodTemplateXml(firstMethod.method, type.type, ""))
    }
  }

  function handleSelectMethod(methodId: string) {
    setSelectedMethodId(methodId)
    resetGuidedParams()
    const method = methods.find((m) => m.id === methodId)
    if (!method) return
    if (
      selectedType?.type === "consulta" &&
      (method.method === "REALIZARCONSULTASQL" || method.method === "REALIZARCONSULTASQLCONTEXTO")
    ) {
      setRequestXml(
        buildConsultaSqlXml(method.method, { codColigada: "", codSentenca: "", parameters: "", context: "" })
      )
      return
    }
    const entityCode =
      selectedType?.type === "dataserver"
        ? (dataservers.find((d) => d.id === selectedDataserverId)?.code ?? "")
        : selectedType?.type === "process"
          ? (processes.find((p) => p.id === selectedProcessId)?.code ?? "")
          : ""
    setRequestXml(buildMethodTemplateXml(method.method, selectedType?.type ?? "", entityCode))
  }

  function handleSelectDataserver(id: string) {
    setSelectedDataserverId(id)
    resetGuidedParams()
    const dataserver = dataservers.find((d) => d.id === id)
    if (dataserver && selectedMethodObj) {
      setRequestXml(buildMethodTemplateXml(selectedMethodObj.method, "dataserver", dataserver.code))
    }
  }

  function handleSelectProcess(id: string) {
    setSelectedProcessId(id)
    resetGuidedParams()
    const process = processes.find((p) => p.id === id)
    if (process && selectedMethodObj) {
      setRequestXml(buildMethodTemplateXml(selectedMethodObj.method, "process", process.code))
    }
  }

  /** ReadView's Filtro from the primary-key inputs — one `TABELA.CAMPO = 'valor'` per filled field. */
  function buildReadViewXml(entityCode: string, tableName: string, values: Record<string, string>): string {
    const nameTag = ENTITY_NAME_TAG[selectedType?.type ?? ""] ?? "DataServerName"
    const filtro = buildPkFiltro(tableName, values)
    return `<ReadView>\n  <${nameTag}>${escapeXml(entityCode)}</${nameTag}>\n  <Filtro>${escapeXml(filtro)}</Filtro>\n</ReadView>`
  }

  function handleReadViewPkChange(values: Record<string, string>) {
    setReadViewPkValues(values)
    const entityCode = selectedType?.type === "process" ? selectedProcessCode : selectedDataserverCode
    setRequestXml(buildReadViewXml(entityCode, dataserverSchemaTables?.[0]?.name ?? "", values))
  }

  function handleRecordValueChange(table: string, field: string, value: string) {
    const next = { ...recordValues, [table]: { ...recordValues[table], [field]: value } }
    setRecordValues(next)
    setRequestXml(buildSaveRecordXml(dataserverSchemaTables ?? [], next, datasetRootName))
  }

  function handlePrimaryKeyValueChange(field: string, value: string) {
    const nextValues = { ...primaryKeyValues, [field]: value }
    setPrimaryKeyValues(nextValues)
    const operation = METHOD_OPERATION[(selectedMethod ?? "") as keyof typeof METHOD_OPERATION] ?? selectedMethod
    const joined = primaryKeyFields.map((f) => nextValues[f.name] ?? "").join(";")
    setRequestXml(
      `<${operation}>\n  <DataServerName>${escapeXml(selectedDataserverCode)}</DataServerName>\n  <PrimaryKey>${escapeXml(joined)}</PrimaryKey>\n</${operation}>`
    )
  }

  /** Runs the one automatic GetSchema round-trip these guided methods need before they're usable:
   *  ExecuteWithXmlParams(Async) loads the process's own sample XML straight into the request box
   *  for the user to fill in; ReadRecord/DeleteRecordByKey load just the dataserver's primary-key
   *  column names, so the user fills in values rather than guessing the key format by hand. */
  useEffect(() => {
    if (!needsGuidedSchema || !guidedParamsKey || guidedParamsKey === guidedParamsLoadedFor) return
    if (!selectedType || !selectedTbcId || schemaInFlightRef.current === guidedParamsKey) return
    const schemaMethod = methods.find((m) => m.method === "GETSCHEMA" || m.method === "GETSCHEMA2")
    if (!schemaMethod) {
      toast.error("Este tipo de endpoint não tem um método GetSchema cadastrado em /admin/soap-endpoints")
      return
    }
    const typeKey = selectedType.type
    const entityCode = typeKey === "process" ? selectedProcessCode : selectedDataserverCode
    if (!entityCode) return
    // Re-bound to plain (non-optional) consts here, in the scope where narrowing still applies —
    // `schemaMethod`/`selectedType` themselves don't narrow across the `load` closure below.
    const schemaMethodId = schemaMethod.id
    const schemaMethodKey = schemaMethod.method

    async function load() {
      schemaInFlightRef.current = guidedParamsKey
      setSchemaFailedKey(null)
      setGuidedParamsLoading(true)
      try {
        const schemaXml = buildMethodTemplateXml(schemaMethodKey, typeKey, entityCode)
        const res = await postJson("/api/soap/execute", {
          endpointTypeId: selectedTypeId,
          methodId: schemaMethodId,
          tbcId: selectedTbcId,
          xml: schemaXml,
          context: requestContext,
          timeout,
        })

        const saved = savedXmlRef.current
        if (typeKey === "process" && !isReadViewMethod) {
          setRequestXml(saved ?? safeFormatXmlDeep(res.data.xmlResponse))
          setResponseTab("fields")
          toast.success("Estrutura de parâmetros do processo carregada — preencha os campos antes de executar")
        } else {
          const allTables = parseDataServerSchema(res.data.xmlResponse)
          const mainTable = allTables[0]
          if (!mainTable) {
            toast.error("Não foi possível interpretar o schema do dataserver")
            return
          }
          if (isDataserverPkMethod) {
            setDataserverSchemaTables(allTables)
            const pkFields = mainTable.fields
              .filter((f) => f.isPrimaryKey)
              .map((f) => ({ name: f.name, caption: f.caption }))
            setPrimaryKeyFields(pkFields)
            const savedParts = saved ? xmlLeafValue(saved, "PrimaryKey").split(";") : []
            setPrimaryKeyValues(
              Object.fromEntries(
                pkFields.map((f, i) => [f.name, savedParts[i] === f.name ? "" : (savedParts[i] ?? "")])
              )
            )
            const operation =
              METHOD_OPERATION[(selectedMethod ?? "") as keyof typeof METHOD_OPERATION] ?? selectedMethod
            setRequestXml(
              saved ??
                `<${operation}>\n  <DataServerName>${escapeXml(entityCode)}</DataServerName>\n  <PrimaryKey>${pkFields.map((f) => f.name).join(";")}</PrimaryKey>\n</${operation}>`
            )
            if (pkFields.length) toast.success("Chave primária carregada — preencha os valores antes de executar")
          } else if (isReadViewMethod) {
            // Tells the user which table(s) the dataserver reads from and turns the main table's
            // primary key into one input per field — the Filtro is built from whatever is filled.
            setDataserverSchemaTables(allTables)
            const pkFields = mainTable.fields
              .filter((f) => f.isPrimaryKey)
              .map((f) => ({ name: f.name, caption: f.caption || f.name }))
            setPrimaryKeyFields(pkFields)
            setReadViewPkValues(saved ? parsePkFiltro(xmlLeafValue(saved, "Filtro")) : {})
            setRequestXml(saved ?? buildReadViewXml(entityCode, mainTable.name, {}))
            toast.success(
              allTables.length === 1
                ? `Tabela identificada: ${allTables[0].name}`
                : `Tabelas identificadas (${allTables.length}): ${allTables.map((t) => t.name).join(", ")}`
            )
          } else {
            // SaveRecord/DeleteRecord — every table of the dataserver becomes a section of inputs
            // in the response card's "Campos" tab; the request XML is rebuilt from those values.
            setDataserverSchemaTables(allTables)
            setDatasetRootName(parseDataServerRootName(res.data.xmlResponse))
            setRecordValues(
              Object.fromEntries(
                (saved ? listXmlLeafGroups(saved) : []).map((g) => [
                  g.name,
                  Object.fromEntries(g.fields.map((f) => [f.label, f.value])),
                ])
              )
            )
            setRequestXml(saved ?? "")
            setResponseTab("fields")
            toast.success("Estrutura de campos carregada — preencha os valores na aba Campos antes de executar")
          }
        }
        savedXmlRef.current = null
        setGuidedParamsLoadedFor(guidedParamsKey)
      } catch (err) {
        const message = isHttpError(err) ? err.response?.data?.error || err.message : (err as Error).message
        setSchemaFailedKey(guidedParamsKey)
        // Possibly just the missing context: keep everything, completing it runs GetSchema again.
        if (!contextComplete) {
          toast.error(`Falha ao carregar o schema (GetSchema): ${message}`, {
            description: "Complete o contexto de execução para tentar de novo.",
          })
          return
        }
        toast.error(`Falha ao carregar o schema (GetSchema): ${message}`, {
          description: "O TBC foi limpo — selecione-o novamente para tentar de novo.",
        })
        // Clearing the TBC (part of guidedParamsKey) is what actually lets the user retry: it
        // forces guidedParamsPending back to a normal "not loaded yet" state instead of getting
        // stuck forever on the same failed key, and re-selecting a TBC re-triggers this effect
        // for a fresh GetSchema attempt.
        setSelectedTbcId("")
        resetGuidedParams()
      } finally {
        schemaInFlightRef.current = null
        setGuidedParamsLoading(false)
      }
    }

    load()
    // Re-runs only when the guided-params identity itself changes — `load` closes over plenty of
    // other state (context, timeout, methods…) that shouldn't each retrigger a fresh GetSchema
    // call on their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsGuidedSchema, guidedParamsKey, guidedParamsLoadedFor, contextComplete, schemaRetry])

  function handleSelectSistema(sistemaId: string) {
    setSelectedSistemaId(sistemaId)
    const sistema = sistemas.find((s) => s.id === sistemaId)
    if (sistema) setContext({ codSystem: sistema.code })
    if (isConsultaSqlMethod && selectedMethod) {
      const newCode = sistema?.code ?? ""
      const operation = METHOD_OPERATION[selectedMethod as keyof typeof METHOD_OPERATION] ?? selectedMethod
      const contextPart =
        selectedMethod === "REALIZARCONSULTASQLCONTEXTO" ? `\n  <context>${escapeXml(sqlContext)}</context>` : ""
      setRequestXml(
        `<${operation}>\n  <codSentenca>${escapeXml(sqlCodSentenca)}</codSentenca>\n  <codColigada>${escapeXml(sqlCodColigada)}</codColigada>\n  <codSistema>${escapeXml(newCode)}</codSistema>\n  <parameters>${escapeXml(sqlParameters)}</parameters>${contextPart}\n</${operation}>`
      )
      // codSistema is part of the sentence's identity (CODCOLIGADA + APLICACAO + CODSENTENCA) — a
      // previous search's parameter fields no longer apply once it changes.
      setSentenceFound(null)
      setSentenceParams([])
      setSentenceParamValues({})
    }
  }

  function handleSelectClient(clientId: string) {
    setSelectedClientId(clientId)
    // A single TBC is picked automatically; with more than one the user must choose.
    const clientTbcs = tbcs.filter((t) => t.client?.id === clientId)
    if (clientTbcs.length === 1) {
      handleSelectTbc(clientTbcs[0].id)
    } else if (!clientTbcs.some((t) => t.id === selectedTbcId)) {
      setSelectedTbcId("")
    }
  }

  function handleSelectTbc(tbcId: string) {
    setSelectedTbcId(tbcId)
    const tbc = tbcs.find((t) => t.id === tbcId)
    if (tbc) setContext({ user: tbc.user })
  }

  // ── Favorites / templates ───────────────────────────────────────────────────
  const router = useRouter()
  const searchParams = useSearchParams()

  /** The current call as a favorite/template stores it; null until a type and method are picked. */
  const savedCallInput = useMemo(() => {
    if (!selectedTypeId || !selectedMethodId) return null
    const snapshot: SoapBuilderSnapshot = {
      typeId: selectedTypeId,
      methodId: selectedMethodId,
      sistemaId: selectedSistemaId,
      clientId: selectedClientId,
      tbcId: selectedTbcId,
      dataserverId: selectedDataserverId,
      processId: selectedProcessId,
      context,
      timeout,
      ...(isConsultaSqlMethod
        ? {
            sql: {
              codColigada: sqlCodColigada,
              codSentenca: sqlCodSentenca,
              parameters: sqlParameters,
              context: sqlContext,
            },
          }
        : {}),
    }
    return {
      dataserver: selectedDataserverCode || undefined,
      process: selectedProcessCode || undefined,
      method: selectedMethod,
      xml: xmlContent,
      snapshot,
    }
  }, [
    selectedTypeId,
    selectedMethodId,
    selectedSistemaId,
    selectedClientId,
    selectedTbcId,
    selectedDataserverId,
    selectedProcessId,
    context,
    timeout,
    isConsultaSqlMethod,
    sqlCodColigada,
    sqlCodSentenca,
    sqlParameters,
    sqlContext,
    selectedDataserverCode,
    selectedProcessCode,
    selectedMethod,
    xmlContent,
  ])
  const savedCallName = [
    selectedMethodObj?.label ?? selectedMethod,
    selectedDataserverCode || selectedProcessCode || selectedType?.label,
    selectedTbc?.client?.name ?? selectedTbc?.name,
  ]
    .filter(Boolean)
    .join(" · ")

  // The favorite/template the current call was opened from — saving changes asks "atualizar ou criar novo".
  const [loadedSavedCall, setLoadedSavedCall] = useState<SoapSavedCall | null>(null)

  /** Restores a favorite/template: selections, context, timeout and the saved request XML. */
  function applySavedCall(call: SoapSavedCall) {
    const snap = call.snapshot
    const type = snap ? endpointTypes.find((t) => t.id === snap.typeId) : undefined
    const method = type?.methods.find((m) => m.id === snap?.methodId)
    if (!snap || !type || !method) {
      toast.error("O tipo ou método salvo não existe mais em /admin/soap-endpoints")
      return
    }
    const tbcExists = !snap.tbcId || tbcs.some((t) => t.id === snap.tbcId)
    setSelectedTypeId(type.id)
    setSelectedMethodId(method.id)
    setSelectedSistemaId(sistemas.some((s) => s.id === snap.sistemaId) ? snap.sistemaId : "")
    setSelectedClientId(clients.some((c) => c.id === snap.clientId) ? snap.clientId : "")
    setSelectedTbcId(tbcExists ? snap.tbcId : "")
    setSelectedDataserverId(dataservers.some((d) => d.id === snap.dataserverId) ? snap.dataserverId : "")
    setSelectedProcessId(processes.some((p) => p.id === snap.processId) ? snap.processId : "")
    setContext(snap.context)
    setTimeout_(snap.timeout)
    resetGuidedParams()
    if (snap.sql) {
      setSqlCodColigada(snap.sql.codColigada)
      setSqlCodSentenca(snap.sql.codSentenca)
      setSqlParameters(snap.sql.parameters)
      setSqlContext(snap.sql.context)
    }
    savedXmlRef.current = call.xml
    setResponse(null)
    setError(null)
    setRequestXml(call.xml)
    setLoadedSavedCall(call)
    toast.success(`${call.kind === "favorite" ? "Favorito" : "Template"} "${call.name}" carregado`)
    if (!tbcExists) toast.warning("O TBC salvo não está mais disponível — selecione outro")
  }

  // /totvs/soap/builder?favorite=<id> | ?template=<id> (from the favorites/templates pages).
  const openedFromUrlRef = useRef(false)
  useEffect(() => {
    if (openedFromUrlRef.current) return
    const favoriteId = searchParams.get("favorite")
    const templateId = searchParams.get("template")
    if (!favoriteId && !templateId) return
    // Applied from a timer callback (not the effect body): the restore sets a lot of state at once,
    // and StrictMode's mount→unmount→mount cancels the first timer so it only runs once.
    const timer = window.setTimeout(() => {
      openedFromUrlRef.current = true
      const call = favoriteId
        ? savedFavorites.find((f) => f.id === favoriteId)
        : savedTemplates.find((t) => t.id === templateId)
      if (call) applySavedCall(call)
      else toast.error(favoriteId ? "Favorito não encontrado" : "Template não encontrado")
      router.replace("/totvs/soap/builder", { scroll: false })
    }, 0)
    return () => window.clearTimeout(timer)
    // Runs once per visit; applySavedCall reads the latest state on that render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Once the user finishes typing the last of the 5 context fields, fire Executar automatically —
  // saves a click for the repetitive methods this context set was built for. Guarded by a
  // signature ref so leaving/re-entering a field that hasn't actually changed doesn't re-execute.
  const lastAutoExecuteSignatureRef = useRef<string | null>(null)

  function maybeAutoExecute() {
    if (loading) return
    if (!selectedTypeId || !selectedMethodId || !selectedTbcId) return
    if (!contextComplete) return
    // Guided methods (SaveRecord, ExecuteWithXmlParams, ReadView…) only auto-load their GetSchema
    // structure once the context is complete — never auto-execute them with empty values.
    if (needsGuidedSchema) return

    const signature = JSON.stringify([
      selectedTypeId,
      selectedMethodId,
      selectedTbcId,
      context.coligate,
      context.branch,
      context.levelEducation,
      context.codSystem,
      context.user,
    ])
    if (lastAutoExecuteSignatureRef.current === signature) return
    lastAutoExecuteSignatureRef.current = signature
    handleExecute()
  }

  function handleJsonChange(newJson: string) {
    setJsonContent(newJson)
    try {
      setXmlContent(jsonToXml(JSON.parse(newJson)))
    } catch {
      /* empty */
    }
  }

  async function copyAsCurl() {
    if (!selectedType || !selectedMethod) return
    const command = soapCurl(fullUrl, soapAction(selectedType.suffix, selectedMethod as Parameters<typeof soapAction>[1]), buildSoapEnvelope(buildFinalRequestXml(), requestContext))
    await navigator.clipboard.writeText(command)
    toast.success("cURL copiado. Preencha usuário e senha antes de rodar.")
  }

  async function handleExecute(confirmed = false) {
    if (!selectedTypeId) {
      toast.error("Selecione o sistema/endpoint")
      return
    }
    if (!selectedMethodId) {
      toast.error("Selecione o método")
      return
    }
    if (!selectedTbcId) {
      toast.error("Selecione o TBC")
      return
    }
    if (guidedParamsPending) {
      toast.error(
        contextComplete
          ? "Aguarde a estrutura de parâmetros ser carregada antes de executar"
          : "Selecione a entidade e o TBC para carregar a estrutura antes de executar"
      )
      return
    }
    if (primaryKeyMissing) {
      toast.error("Preencha todos os campos da chave primária antes de executar")
      return
    }
    if (isXmlParamMethod && selectedType?.type === "dataserver" && !xmlContent.trim()) {
      toast.error("Preencha ao menos um campo na aba Campos antes de executar")
      return
    }
    if (isConsultaSqlMethod) {
      if (!sqlCodColigada.trim()) {
        toast.error("Informe a coligada da sentença")
        return
      }
      if (!sqlCodSentenca.trim()) {
        toast.error("Informe o código da sentença")
        return
      }
      if (!selectedSistemaCode) {
        toast.error("Selecione o Sistema TOTVS — o codSistema é obrigatório")
        return
      }
      const missingParam = sentenceParams.find((p) => (sentenceParamValues[p] ?? "") === "")
      if (missingParam) {
        toast.error(`Preencha o parâmetro "${missingParam}" da sentença antes de executar`)
        return
      }
    }

    // Last step before something changes in the client's RM: show where it is going.
    if (!confirmed && confirmWrites && isSoapWriteMethod(selectedMethod)) {
      setConfirmingWrite(true)
      return
    }

    setLoading(true)
    setError(null)
    setResponse(null)
    setSchemaTables(null)
    setSchemaSourceType(null)
    setDataTables(null)
    setNoDataWarning(null)

    try {
      const res = await postJson("/api/soap/execute", {
        endpointTypeId: selectedTypeId,
        methodId: selectedMethodId,
        tbcId: selectedTbcId,
        xml: buildFinalRequestXml(),
        context: requestContext,
        timeout,
      })

      setResponse(res.data)
      if (responseTab === "fields") setResponseTab("xml")
      setResponseVersion((v) => v + 1)
      toast.success(`Executado em ${formatDuration(res.data.duration)}`)

      // GetSchema on a dataserver/processo defaults straight to the table view — that's the whole
      // point of asking for a schema — parsed into per-table field lists (dataserver: real XSD
      // metadata; processo: inferred from the one sample instance TOTVS returns, see soap-schema.ts).
      const isSchemaCall = selectedMethod === "GETSCHEMA" || selectedMethod === "GETSCHEMA2"
      const entityType = selectedType?.type
      if (isSchemaCall && (entityType === "dataserver" || entityType === "process")) {
        const tables =
          entityType === "process"
            ? parseProcessSchema(res.data.xmlResponse)
            : parseDataServerSchema(res.data.xmlResponse)
        setSchemaTables(tables)
        setSchemaSourceType(entityType)
        setResponseTab("table")
      } else if (
        selectedMethod === "READVIEW" ||
        selectedMethod === "READRECORD" ||
        selectedMethod === "REALIZARCONSULTASQL" ||
        selectedMethod === "REALIZARCONSULTASQLCONTEXTO"
      ) {
        // Same idea as GetSchema above, just rendered from actual row data instead of field
        // metadata — see SoapDataTableView. ReadRecord's result is the exact same DataSet-row
        // shape ReadView's is (just without the NewDataSet wrapper), and RealizarConsultaSQL(Contexto)
        // returns that same NewDataSet/Resultado shape too (confirmed against TOTVS's own docs), so
        // the same structural parser applies unchanged to all four.
        let tables = parseReadViewResult(res.data.xmlResponse)

        if (tables.length === 0) {
          // A 200 with no SOAP fault but zero rows is exactly how TOTVS signals "no permission on
          // this dataserver" or "nothing to read" for ReadRecord/ReadView (confirmed in TOTVS's
          // own docs: an unmatched key returns "no more than the XSD", never a fault) — surfaced
          // the same way a real fault is (toast + response-box text), not left as a silent empty table.
          const message =
            selectedMethod === "REALIZARCONSULTASQL" || selectedMethod === "REALIZARCONSULTASQLCONTEXTO"
              ? "Nenhum dado retornado. Verifique o codSentenca/codColigada/codSistema informados e os parâmetros da sentença SQL."
              : "Nenhum dado retornado. Verifique se você possui permissão para este dataserver/registro ou se os dados informados realmente existem."
          setNoDataWarning(message)
          toast.error(message)
        } else if (selectedMethod === "READRECORD" && dataserverSchemaTables) {
          // ReadRecord's response only ever contains the tables that actually have a row — a
          // related table TOTVS checked but found nothing for is simply absent from the XML, so
          // cross-reference against the dataserver's own schema (already fetched for the primary
          // key above) to surface every table the user expects to see, flagging the missing ones.
          const foundNames = new Set(tables.map((t) => t.name))
          const missingTables: DataTable[] = dataserverSchemaTables
            .filter((t) => !foundNames.has(t.name))
            .map((t) => ({ name: t.name, columns: [], rows: [] }))
          tables = [...tables, ...missingTables]
        }

        setDataTables(tables)
        setResponseTab("table")
      }
    } catch (err) {
      const msg = isHttpError(err) ? err.response?.data?.error || err.message : (err as Error).message
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  function handleCopyXml() {
    navigator.clipboard.writeText(xmlContent)
    toast.success("XML copiado")
  }

  function handleDownloadXml() {
    const blob = new Blob([xmlContent], { type: "text/xml" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `soap-request-${Date.now()}.xml`
    a.click()
    URL.revokeObjectURL(url)
  }

  const renderTable = useCallback((jsonData: Record<string, unknown> | null, emptyMessage: string) => {
    if (!jsonData || typeof jsonData !== "object")
      return <p className="text-muted-foreground text-sm p-4">{emptyMessage}</p>
    const entries = Object.entries(jsonData)
    if (entries.length === 0) return <p className="text-muted-foreground text-sm p-4">{emptyMessage}</p>

    const firstValue = entries[0][1]
    if (Array.isArray(firstValue)) {
      if (firstValue.length === 0) return <p className="text-muted-foreground text-sm p-4">{emptyMessage}</p>
      const columns = Object.keys(firstValue[0] || {})
      return (
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead key={col}>{col}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(firstValue as Record<string, unknown>[]).map((row, i) => (
              <TableRow key={i}>
                {columns.map((col) => (
                  <TableCell key={col}>{String(row[col] ?? "")}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )
    }

    return (
      <Table>
        <TableBody>
          {entries.map(([key, value]) => (
            <TableRow key={key}>
              <TableHead className="w-1/3">{key}</TableHead>
              <TableCell>{String(value ?? "")}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )
  }, [])

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl md:text-2xl font-bold font-heading">Integração SOAP</h1>
          <p className="text-sm text-muted-foreground">Builder de chamadas SOAP para TOTVS RM</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SoapSavedCallsBar
            favorites={savedFavorites}
            templates={savedTemplates}
            current={savedCallInput}
            suggestedName={savedCallName}
            onOpen={applySavedCall}
            loaded={loadedSavedCall}
            onLoadedChange={setLoadedSavedCall}
          />
          <Button variant="outline" size="sm" onClick={handleCopyXml}>
            <Copy className="h-4 w-4 mr-2" /> Copiar XML
          </Button>
          <Button variant="outline" size="sm" onClick={handleDownloadXml}>
            <Download className="h-4 w-4 mr-2" /> Download
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6 space-y-4">
          <fieldset className="space-y-3 rounded-xl border p-3">
            <legend className="px-1 text-sm font-medium text-muted-foreground">Destino da chamada</legend>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Field>
                <FieldLabel>Tipo</FieldLabel>
                <Select
                  items={endpointTypes.map((t) => ({ value: t.id, label: `${t.label} (${t.type})` }))}
                  value={selectedTypeId || null}
                  onValueChange={(v) => {
                    const type = endpointTypes.find((t) => t.id === v)
                    if (type) handleSelectType(type)
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecionar tipo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {endpointTypes.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.label} ({t.type})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {selectedType?.type === "dataserver" && (
                <Field>
                  <FieldLabel>Dataserver</FieldLabel>
                  <Combobox
                    items={dataservers.map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }))}
                    value={selectedDataserverId}
                    onValueChange={handleSelectDataserver}
                    placeholder="Selecionar dataserver..."
                    searchPlaceholder="Buscar dataserver..."
                    emptyText="Nenhum dataserver encontrado."
                  />
                </Field>
              )}
              {selectedType?.type === "process" && (
                <Field>
                  <FieldLabel>Processo</FieldLabel>
                  <Combobox
                    items={processes.map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))}
                    value={selectedProcessId}
                    onValueChange={handleSelectProcess}
                    placeholder="Selecionar processo..."
                    searchPlaceholder="Buscar processo..."
                    emptyText="Nenhum processo encontrado."
                  />
                </Field>
              )}
              <Field>
                <FieldLabel>Método</FieldLabel>
                <Select
                  items={methods.map((m) => ({ value: m.id, label: `${m.label} (${m.method})` }))}
                  value={selectedMethodId || null}
                  onValueChange={(v) => handleSelectMethod(v || "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecionar método..." />
                  </SelectTrigger>
                  <SelectContent>
                    {methods.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.label} ({m.method})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Sistema TOTVS</FieldLabel>
                <Select
                  items={sistemas.map((s) => ({ value: s.id, label: `${s.code} - ${s.internalName}` }))}
                  value={selectedSistemaId || null}
                  onValueChange={(v) => handleSelectSistema(v || "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecionar sistema..." />
                  </SelectTrigger>
                  <SelectContent>
                    {sistemas.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.code} - {s.internalName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel>Cliente</FieldLabel>
                <ClientSelect
                  searchable
                  clients={clients}
                  value={selectedClientId}
                  onValueChange={handleSelectClient}
                  placeholder="Selecionar cliente..."
                />
              </Field>
              <Field>
                <FieldLabel>TBC</FieldLabel>
                <Combobox
                  items={tbcsForClient.map((t) => ({
                    value: t.id,
                    label: `${t.name}${t.client ? ` (${t.client.name})` : ""}`,
                  }))}
                  value={selectedTbcId}
                  onValueChange={handleSelectTbc}
                  placeholder="Selecionar TBC..."
                  searchPlaceholder="Buscar TBC..."
                  emptyText="Nenhum TBC encontrado."
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto]">
              <Field>
                <FieldLabel>URL da requisição</FieldLabel>
                <Input
                  value={fullUrl}
                  readOnly
                  className="w-full font-mono text-xs"
                  placeholder="Selecione o sistema e o TBC..."
                />
              </Field>
              <Field>
                <FieldLabel>Tempo limite (ms)</FieldLabel>
                <Input
                  type="number"
                  value={timeout}
                  onChange={(e) => setTimeout_(Number(e.target.value))}
                  className="w-full md:w-40"
                />
              </Field>
            </div>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border p-3">
            <legend className="px-1 text-sm font-medium text-muted-foreground">Contexto de execução</legend>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
              <Field>
                <FieldLabel>Coligada</FieldLabel>
                <Input
                  type="number"
                  value={context.coligate ?? ""}
                  onChange={(e) => setContext({ coligate: e.target.value === "" ? null : Number(e.target.value) })}
                  onBlur={maybeAutoExecute}
                  className="w-full"
                />
              </Field>
              <Field>
                <FieldLabel>Filial</FieldLabel>
                <Input
                  type="number"
                  value={context.branch ?? ""}
                  onChange={(e) => setContext({ branch: e.target.value === "" ? null : Number(e.target.value) })}
                  onBlur={maybeAutoExecute}
                  className="w-full"
                />
              </Field>
              <Field>
                <FieldLabel>Nível de Ensino</FieldLabel>
                <Input
                  type="number"
                  value={context.levelEducation ?? ""}
                  onChange={(e) =>
                    setContext({ levelEducation: e.target.value === "" ? null : Number(e.target.value) })
                  }
                  onBlur={maybeAutoExecute}
                  className="w-full"
                />
              </Field>
              <Field>
                <FieldLabel>Código do Sistema</FieldLabel>
                <Input
                  value={context.codSystem}
                  onChange={(e) => setContext({ codSystem: e.target.value })}
                  onBlur={maybeAutoExecute}
                  className="w-full"
                />
              </Field>
              <Field>
                <FieldLabel>Usuário</FieldLabel>
                <Input
                  value={context.user}
                  onChange={(e) => setContext({ user: e.target.value })}
                  onBlur={maybeAutoExecute}
                  className="w-full"
                />
              </Field>
            </div>
          </fieldset>

          {(isReadViewMethod || isDataserverPkMethod || isXmlParamMethod || isConsultaSqlMethod) && (
            <fieldset className="space-y-3 rounded-xl border p-3">
              <legend className="px-1 text-sm font-medium text-muted-foreground">Parâmetros do método</legend>

              {isConsultaSqlMethod && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-2">
                      <Label>
                        Coligada da sentença <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        type="number"
                        value={sqlCodColigada}
                        onChange={(e) => handleSqlFieldChange("codColigada", e.target.value)}
                        className="w-full"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>
                        Código da sentença <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        value={sqlCodSentenca}
                        onChange={(e) => handleSqlFieldChange("codSentenca", e.target.value)}
                        className="w-full"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">
                        Código do sistema (Sistema TOTVS) <span className="text-destructive">*</span>
                      </Label>
                      <Input value={selectedSistemaCode} readOnly required className="w-full" />
                    </div>
                    {isConsultaSqlContextoMethod && (
                      <Field>
                        <FieldLabel>Contexto (ex.: CODCOLIGADA=1)</FieldLabel>
                        <Input
                          value={sqlContext}
                          onChange={(e) => handleSqlFieldChange("context", e.target.value)}
                          className="w-full"
                        />
                      </Field>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleSearchSentence}
                      disabled={
                        sentenceLookupLoading ||
                        !sqlCodColigada.trim() ||
                        !sqlCodSentenca.trim() ||
                        !selectedSistemaCode ||
                        !selectedTbcId
                      }
                    >
                      {sentenceLookupLoading ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <Search className="h-4 w-4 mr-2" />
                      )}
                      Buscar sentença
                    </Button>
                    {sentenceFound === true && (
                      <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-500">
                        <CircleCheck className="h-3.5 w-3.5" />
                        Sentença encontrada
                        {sentenceParams.length > 0
                          ? ` — ${sentenceParams.length} parâmetro(s) identificado(s)`
                          : " — sem parâmetros"}
                      </span>
                    )}
                    {sentenceFound === false && (
                      <span className="flex items-center gap-1 text-xs text-destructive">
                        <CircleX className="h-3.5 w-3.5" />
                        Sentença não encontrada
                      </span>
                    )}
                  </div>

                  {sentenceFound === true && sentenceParams.length > 0 ? (
                    <div className="space-y-2">
                      <Label>Parâmetros da sentença</Label>
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4">
                        {sentenceParams.map((param) => (
                          <div key={param} className="space-y-2">
                            <Label className="text-xs text-muted-foreground">
                              {param} <span className="text-destructive">*</span>
                            </Label>
                            <Input
                              value={sentenceParamValues[param] ?? ""}
                              onChange={(e) => handleSentenceParamValueChange(param, e.target.value)}
                              className="w-full"
                              required
                            />
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Todos os parâmetros identificados na sentença devem ser preenchidos para executar.
                      </p>
                    </div>
                  ) : sentenceFound === true ? (
                    <p className="text-sm text-muted-foreground">Esta sentença não possui parâmetros.</p>
                  ) : (
                    <Field>
                      <FieldLabel>
                        Parâmetros (ex.: CODUSUARIO=MESTRE — múltiplos separados por &quot;;&quot;)
                      </FieldLabel>
                      <Input
                        value={sqlParameters}
                        onChange={(e) => handleSqlFieldChange("parameters", e.target.value)}
                        className="w-full"
                      />
                      <p className="text-xs text-muted-foreground">
                        Ou use &quot;Buscar sentença&quot; acima para identificar os parâmetros automaticamente.
                      </p>
                    </Field>
                  )}
                  {!selectedSistemaCode && (
                    <p className="text-xs text-muted-foreground">
                      Selecione o Sistema TOTVS acima para preencher o codSistema automaticamente.
                    </p>
                  )}
                </div>
              )}

              {isReadViewMethod && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="mb-0">Tabela(s) do dataserver</Label>
                    {guidedParamsLoading ? (
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" /> Identificando...
                      </span>
                    ) : dataserverSchemaTables && dataserverSchemaTables.length ? (
                      dataserverSchemaTables.map((table) => (
                        <Tooltip key={table.name}>
                          <TooltipTrigger
                            render={
                              <Badge variant="outline" className="cursor-default font-mono text-xs">
                                <Table2 className="h-3 w-3 mr-1" />
                                {table.name}
                              </Badge>
                            }
                          />
                          <TooltipContent className="max-w-xs">
                            {table.fields.length
                              ? `Campos: ${table.fields.map((f) => f.name).join(", ")}`
                              : "Sem campos"}
                          </TooltipContent>
                        </Tooltip>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Selecione o dataserver e o TBC para identificar automaticamente.
                      </span>
                    )}
                  </div>
                  {guidedParamsPending && !guidedParamsLoading ? (
                    <p className="text-sm text-muted-foreground">
                      Selecione o dataserver e o TBC para carregar a chave primária automaticamente.
                    </p>
                  ) : (
                    !guidedParamsLoading && (
                      <div className="space-y-2">
                        <Label>Filtro pela chave primária (preencha apenas os campos desejados)</Label>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4 [&>div]:contents">
                          <PrimaryKeyInputs
                            fields={primaryKeyFields}
                            values={readViewPkValues}
                            onChange={handleReadViewPkChange}
                          />
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}

              {isDataserverPkMethod &&
                (guidedParamsLoading ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando chave primária do dataserver...
                  </p>
                ) : primaryKeyFields.length ? (
                  <div className="space-y-2">
                    <Label>Chave primária</Label>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4">
                      {primaryKeyFields.map((field) => (
                        <div key={field.name} className="space-y-2">
                          <Label className="text-xs text-muted-foreground">
                            {field.caption || field.name} ({field.name})
                          </Label>
                          <Input
                            value={primaryKeyValues[field.name] ?? ""}
                            onChange={(e) => handlePrimaryKeyValueChange(field.name, e.target.value)}
                            className="w-full"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {guidedParamsPending
                      ? "Selecione o dataserver e o TBC para carregar a chave primária automaticamente."
                      : "Este Data Server não declara chave primária no schema."}
                  </p>
                ))}

              {isXmlParamMethod && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  {guidedParamsLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Carregando estrutura de campos...
                    </>
                  ) : guidedParamsPending ? (
                    "Selecione a entidade e o TBC para carregar a estrutura automaticamente."
                  ) : (
                    'Estrutura carregada — preencha os valores na aba "Campos" do card Resposta.'
                  )}
                </p>
              )}

              {recordKeyTables.map((table) => (
                <SoapPrimaryKeyFields
                  key={table.name}
                  title={`Chave primária — ${table.name}`}
                  fields={table.fields
                    .filter((f) => f.isPrimaryKey && isSendableField(f))
                    .map((f) => ({
                      key: `${table.name}.${f.name}`,
                      label: f.caption && f.caption !== f.name ? `${f.caption} (${f.name})` : f.name,
                      value: recordValues[table.name]?.[f.name] ?? "",
                      onChange: (value) => handleRecordValueChange(table.name, f.name, value),
                    }))}
                />
              ))}
              {recordKeyTables.length === 0 &&
                isXmlParamMethod &&
                selectedType?.type === "dataserver" &&
                !guidedParamsPending && (
                  <p className="text-sm text-muted-foreground">
                    Este Data Server não declara chave primária no schema.
                  </p>
                )}

              {processKey ? (
                <div className="space-y-2">
                  <SoapPrimaryKeyFields
                    title={processKey.tableName ? `Chave primária — ${processKey.tableName}` : "Chave primária"}
                    fields={processKey.fields.map(({ name, value, path }) => ({
                      key: name,
                      label: name,
                      value,
                      disabled: !path,
                      onChange: (next) => path && setRequestXml(setXmlLeafValue(xmlContent, path, next)),
                    }))}
                  />
                  {processKey.fields.some((f) => !f.path) && (
                    <p className="text-xs text-muted-foreground">
                      O processo declara a chave, mas o modelo não traz onde gravar o valor — informe em &quot;Ver
                      requisição&quot;.
                    </p>
                  )}
                </div>
              ) : (
                hasProcessFields && (
                  <p className="text-sm text-muted-foreground">Este processo não declara chave primária.</p>
                )
              )}

              {schemaFailed && (
                <Button type="button" variant="outline" size="sm" onClick={() => setSchemaRetry((n) => n + 1)}>
                  Tentar carregar a estrutura novamente
                </Button>
              )}
            </fieldset>
          )}

          <div className="flex items-center justify-between gap-2">
            <ConfirmDialog
              open={confirmingWrite}
              onOpenChange={setConfirmingWrite}
              variant="destructive"
              title="Executar no TOTVS RM?"
              description="Este método grava, exclui ou executa um processo no RM. Confira o destino."
              confirmLabel="Executar"
              onConfirm={() => {
                setConfirmingWrite(false)
                void handleExecute(true)
              }}
            >
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {[
                  ["Cliente", selectedTbc?.client?.name],
                  ["TBC", selectedTbc?.name],
                  ["Coligada", requestContext.coligate],
                  [selectedProcessCode ? "Processo" : "Data Server", selectedDataserverCode || selectedProcessCode],
                  ["Método", selectedMethodObj?.label ?? selectedMethod],
                ].map(([label, value]) => (
                  <Fragment key={String(label)}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="break-all font-medium">{value || "—"}</dd>
                  </Fragment>
                ))}
              </dl>
            </ConfirmDialog>
            <Button
              onClick={() => handleExecute()}
              disabled={loading || guidedParamsPending || consultaSqlMissingRequired || primaryKeyMissing}
            >
              {loading || guidedParamsLoading ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Play className="h-4 w-4 mr-2" />
              )}
              Executar
            </Button>
            <Dialog open={requestDialogOpen} dirty={false} onOpenChange={setRequestDialogOpen}>
              <DialogTrigger
                render={
                  <Button variant="outline">
                    <Code2 className="h-4 w-4 mr-2" /> Ver requisição
                  </Button>
                }
              />
              <DialogContent size="lg">
                <DialogHeader>
                  <DialogTitle>Requisição SOAP</DialogTitle>
                </DialogHeader>
                <DialogBody className="flex min-h-0 flex-1 flex-col">
                  <Tabs value={activeTab} onValueChange={setActiveTab}>
                    <TabsList>
                      <TabsTrigger value="xml">
                        <Code2 className="h-3 w-3 mr-1" /> XML
                      </TabsTrigger>
                      <TabsTrigger value="json">
                        <FileJson className="h-3 w-3 mr-1" /> JSON
                      </TabsTrigger>
                      <TabsTrigger value="full">
                        <Globe className="h-3 w-3 mr-1" /> XML Completo
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                  {activeTab === "xml" ? (
                    <CodeEditor
                      value={xmlContent}
                      onChange={handleXmlChange}
                      language="xml"
                      resetKey={requestVersion}
                      minHeight="55vh"
                    />
                  ) : activeTab === "json" ? (
                    <CodeEditor
                      value={jsonContent}
                      onChange={handleJsonChange}
                      language="json"
                      resetKey={requestVersion}
                      minHeight="55vh"
                    />
                  ) : (
                    <CodeEditor value={fullEnvelope} language="xml" readOnly resetKey={fullEnvelope} minHeight="55vh" />
                  )}
                </DialogBody>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline">Fechar</Button>} />
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardContent>
      </Card>

      <PendingRegion pending={loading}>
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>Resposta</span>
              {response && (
                <div className="flex items-center gap-2">
                  {!!dataTables?.some((t) => t.rows.length) && (
                    <Button type="button" variant="outline" size="sm" onClick={() => void exportRowsAsXlsx(tablesAsSheet(dataTables), "resposta-soap", { autoWidth: true, autoFilter: true })}>
                      <FileSpreadsheet className="h-4 w-4 mr-1" /> Excel
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={copyAsCurl} title="Sem usuário e senha">
                    <Terminal className="h-4 w-4 mr-1" /> Copiar cURL
                  </Button>
                  <Badge variant="outline">{formatDuration(response.duration)}</Badge>
                  <Badge variant={response.status < 400 ? "default" : "destructive"}>{response.status}</Badge>
                </div>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {noDataWarning && (
              <Alert variant="destructive" className="mb-3">
                <TriangleAlert />
                <AlertTitle>Nenhum dado retornado</AlertTitle>
                <AlertDescription>{noDataWarning}</AlertDescription>
              </Alert>
            )}
            <Tabs value={responseTab} onValueChange={setResponseTab}>
              <TabsList className="mb-2">
                {isXmlParamMethod && (
                  <TabsTrigger value="fields">
                    <ListChecks className="h-3 w-3 mr-1" /> Campos
                  </TabsTrigger>
                )}
                <TabsTrigger value="xml">XML</TabsTrigger>
                <TabsTrigger value="json">JSON</TabsTrigger>
                <TabsTrigger value="raw">Raw</TabsTrigger>
                <TabsTrigger value="table">
                  <Table2 className="h-3 w-3 mr-1" /> Tabela
                </TabsTrigger>
              </TabsList>
              {isXmlParamMethod && (
                <TabsContent value="fields" className="m-0">
                  {guidedParamsLoading ? (
                    <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> Carregando estrutura de campos...
                    </p>
                  ) : guidedParamsPending ? (
                    <p className="p-4 text-sm text-muted-foreground">
                      Selecione a entidade e o TBC para carregar a estrutura automaticamente.
                    </p>
                  ) : selectedType?.type === "dataserver" ? (
                    <SchemaRecordFields
                      dataserverCode={selectedDataserverCode}
                      tables={dataserverSchemaTables ?? []}
                      values={recordValues}
                      onChange={handleRecordValueChange}
                    />
                  ) : (
                    <XmlLeafFields xml={xmlContent} onChange={setRequestXml} />
                  )}
                </TabsContent>
              )}
              <TabsContent value="xml" className="m-0">
                {response ? (
                  <CodeEditor
                    value={safeFormatXmlDeep(response.xmlResponse)}
                    language="xml"
                    readOnly
                    theme="dark"
                    resetKey={responseVersion}
                    minHeight="400px"
                  />
                ) : error ? (
                  <pre className="text-xs font-mono text-destructive whitespace-pre-wrap p-3">{error}</pre>
                ) : (
                  <p className="text-muted-foreground text-sm p-4">Execute uma chamada para ver a resposta</p>
                )}
              </TabsContent>
              <TabsContent value="json" className="m-0">
                {response ? (
                  <CodeEditor
                    value={JSON.stringify(response.jsonResponse, null, 2)}
                    language="json"
                    readOnly
                    theme="dark"
                    resetKey={responseVersion}
                    minHeight="400px"
                  />
                ) : (
                  <p className="text-muted-foreground text-sm p-4">Execute uma chamada para ver a resposta</p>
                )}
              </TabsContent>
              <TabsContent value="raw" className="m-0">
                <ScrollArea className="h-[400px] rounded-lg border border-input p-4">
                  {response ? (
                    <pre className="text-xs font-mono whitespace-pre-wrap">{response.xmlResponse}</pre>
                  ) : (
                    <p className="text-muted-foreground text-sm">Execute uma chamada para ver a resposta raw</p>
                  )}
                </ScrollArea>
              </TabsContent>
              <TabsContent value="table" className="m-0">
                <ScrollArea
                  className={
                    schemaTables || dataTables
                      ? "h-[600px] rounded-lg border border-input p-3"
                      : "h-[400px] rounded-lg border border-input"
                  }
                >
                  {response && schemaTables ? (
                    <SoapSchemaView tables={schemaTables} showPrimaryKey={schemaSourceType === "dataserver"} />
                  ) : response && dataTables ? (
                    <SoapDataTableView tables={dataTables} />
                  ) : response ? (
                    <div>{renderTable(response.jsonResponse, "Sem dados tabulares")}</div>
                  ) : (
                    <p className="text-muted-foreground text-sm p-4">Execute uma chamada para ver os dados em tabela</p>
                  )}
                </ScrollArea>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </PendingRegion>
    </div>
  )
}
