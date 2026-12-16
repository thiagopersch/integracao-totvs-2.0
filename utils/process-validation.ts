import { parseProcessSchema } from "@/utils/soap-schema"

/**
 * TOTVS has no "IsValidProcess": a process code is valid when `wsProcess.GetSchema` answers with the
 * process's parameter object. An unknown code comes back as plain text or as an empty response
 * wrapper (SOAP Faults are already thrown by soapService).
 */
export function isProcessSchemaResponse(xml: string): boolean {
  const body = xml.trimStart()
  if (!body.startsWith("<") || /^<(?:\w+:)?GetSchemaResponse[\s/>]/.test(body)) return false
  return parseProcessSchema(body).length > 0
}
