/** Request templates of the SOAP builder, shared by the web screen and the mobile app. */
import { METHOD_OPERATION } from "@/utils/soap-envelope"

/** The 2 endpoint types whose methods operate on one specific catalog entry — TOTVS's generic
 *  wsDataServer/wsProcess folders take the entry name as the method's first parameter
 *  (`DataServerName` confirmed live against wsDataServer.ReadView/SaveRecord, see
 *  services/rm-sentence.service.ts; `ProcessServerName` confirmed live against
 *  wsProcess.GetSchema — NOT `ProcessName`, which TOTVS rejects with "Código do objeto não foi
 *  informado."). */
export const ENTITY_NAME_TAG: Record<string, "DataServerName" | "ProcessServerName"> = {
  dataserver: "DataServerName",
  process: "ProcessServerName",
}

/** These are the ws-wide auth handshake (AUTENTICAACESSO/CHECKSERVICEACTIVITY) plus
 *  GETPROCESSSTATUS — the latter takes a job/exec id, not a process name, so `ProcessServerName`
 *  must never be injected into it. Its real param tag casing isn't confirmed live (unlike every
 *  other tag in this file), so the template just leaves a comment rather than guessing wrong —
 *  the `ProcessName` guess for a *different* method already cost a real bug once. */
const ENTITY_EXEMPT_METHODS = new Set(["AUTENTICAACESSO", "CHECKSERVICEACTIVITY", "GETPROCESSSTATUS"])

/** ExecuteWithXmlParams(Async) and SaveRecord/DeleteRecord don't take their XML payload as plain
 *  child elements — TOTVS wants it CDATA-wrapped inside `strXmlParams`/`XML` (confirmed against
 *  TOTVS's own docs). The request box only ever holds that inner payload for these 4 methods —
 *  never the `<ProcessServerName>`/`<DataServerName>` wrapper — because `buildFinalRequestXml`
 *  below applies that wrapper (with the CDATA) at execute/preview time. */
export const XML_PARAM_WRAP_METHODS = new Set([
  "EXECUTEWITHXMLPARAMS",
  "EXECUTEWITHXMLPARAMSASYNC",
  "SAVERECORD",
  "DELETERECORD",
])
export const XML_PARAM_TAG: Record<string, "strXmlParams" | "XML"> = {
  EXECUTEWITHXMLPARAMS: "strXmlParams",
  EXECUTEWITHXMLPARAMSASYNC: "strXmlParams",
  SAVERECORD: "XML",
  DELETERECORD: "XML",
}

/** `methodName` is the raw `SoapMethod` enum value (e.g. "READRECORD") as stored in the DB —
 *  translated here to the real PascalCase TOTVS operation name (e.g. "ReadRecord") via
 *  `METHOD_OPERATION`, since the root element sent on the wire must match that exact casing. */
export function buildMethodTemplateXml(methodName: string, typeKey: string, entityCode: string): string {
  const operation = METHOD_OPERATION[methodName as keyof typeof METHOD_OPERATION] ?? methodName
  if (XML_PARAM_WRAP_METHODS.has(methodName)) {
    return "<!-- Selecione a entidade e o TBC para carregar a estrutura automaticamente -->"
  }
  if (methodName === "GETPROCESSSTATUS") {
    return `<${operation}>\n  <!-- Preencha o JobID/ExecID retornados por ExecuteWithXmlParamsAsync -->\n</${operation}>`
  }
  const tag = ENTITY_NAME_TAG[typeKey]
  if (!tag || !entityCode || ENTITY_EXEMPT_METHODS.has(methodName)) return `<${operation} />`
  return `<${operation}>\n  <${tag}>${entityCode}</${tag}>\n</${operation}>`
}
