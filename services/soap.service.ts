import { withSpan } from "@/lib/tracing";
import { clampTimeout, getIntegrationConfig } from "@/lib/integration-config";
import { forgetSoapAuth, isSoapAuthCached, rememberSoapAuth, soapAuthCacheKey } from "@/lib/soap-auth-cache";
import axios from "axios";
import { XMLParser } from "fast-xml-parser";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { buildSoapEnvelope, METHOD_OPERATION, soapAction as resolveSoapAction, soapUrl, soapUrlPort, type SoapContext } from "@/utils/soap-envelope";
import { notificationService } from "@/services/notification.service";
import { buildSoapCallFailedNotification } from "@/lib/notification-types";
import { classifyError, isPermissionDeniedMessage, type ErrorKind } from "@/lib/error-kind";
import { extractEntityName } from "@/utils/xml";
import { WS_NAME_LABELS, type WsName } from "@/lib/ws-names";
import { Prisma, type SoapMethod } from "@/generated/prisma/client";
import { decryptSecret } from "@/lib/secret-box";
import { tbcLinkProblem } from "@/lib/url-safety";

export { WS_NAME_LABELS, type WsName };

export type TbcCredentials = {
  id?: string;
  name?: string;
  link: string;
  user: string;
  password: string;
  notRequiredLicense: boolean;
  clientId?: string;
  clientName?: string;
};

export type SoapRequest = {
  tbc: TbcCredentials;
  wsName: WsName;
  method: SoapMethod;
  xml: string;
  context?: SoapContext;
  timeout?: number;
  endpointType?: string;
  /** `false` refuses to follow HTTP redirects — for links typed in a form, where a redirect could carry the credentials elsewhere. */
  followRedirects?: boolean;
};

export type SoapResponse = {
  xmlResponse: string;
  jsonResponse: Record<string, unknown>;
  duration: number;
  status: number;
};

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseAttributeValue: true,
  trimValues: true,
});

/** Methods that change data or start work in the RM: a retry after a timeout/5xx could run them twice. */
const NON_IDEMPOTENT = new Set<SoapMethod>([
  "SAVERECORD",
  "DELETERECORD",
  "DELETERECORDBYKEY",
  "EXECUTEPROCESS",
  "EXECUTEWITHXMLPARAMS",
  "EXECUTEWITHXMLPARAMSASYNC",
  "EXECUTE",
  "GENERATEREPORT",
  "GENERATEREPORTASYNCHRONOUS",
]);

/** Wraps XML that is itself passed as the *content* of a SOAP parameter (e.g. SaveRecord's XML field), per TOTVS's requirement. */
export function cdata(xml: string): string {
  return `<![CDATA[${xml}]]>`;
}

/**
 * Every `xs:string`-typed *Result (GetSchema/ReadView/ReadRecord/SaveRecord/RealizarConsultaSQL…)
 * carries a SECOND, nested XML document as an entity-escaped string (confirmed against a real
 * ReadView response: `&lt;NewDataSet&gt;&amp;#xD;&lt;GConsSql&gt;...`). It must be decoded before
 * being handed to the XML parser, or the parser sees literal "&lt;" text (not a tag) and silently
 * returns {} — which is why rows/results looked like they came back empty.
 */
export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9A-Fa-f]+);/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&"); // must be last so "&amp;lt;" round-trips to literal "&lt;" text, not "<"
}

function extractSoapResponse(xml: string, method: SoapMethod): string {
  const operation = METHOD_OPERATION[method] ?? method;
  const resultTag = new RegExp(`<${operation}Result[^>]*>([\\s\\S]*?)</${operation}Result>`, "i");
  const match = xml.match(resultTag);
  if (match) return decodeXmlEntities(match[1].trim());
  // Fallback: the whole <Body> is already real, single-layer XML — fast-xml-parser decodes its
  // entities itself during normal parsing, so it must NOT be pre-decoded here too (that would
  // turn a legitimately-escaped "&lt;" in element text into a bare "<" and break parsing).
  const bodyMatch = xml.match(/<(?:soap:)?Body[^>]*>([\s\S]*?)<\/(?:soap:)?Body>/i);
  if (bodyMatch) return bodyMatch[1].trim();
  return xml;
}

class SoapFaultError extends Error {}

/** The TBC user authenticated, but its TOTVS profile has no access to the requested Data
 *  Server/process. Thrown (after logging) so callers can show a dedicated message instead of a
 *  generic failure; `entityName` is the Data Server/process code from the request, when known. */
export class SoapPermissionDeniedError extends Error {
  constructor(
    message: string,
    readonly entityName?: string
  ) {
    super(message);
    this.name = "SoapPermissionDeniedError";
  }
}

/** Detects a SOAP 1.1 <Fault> in the response body — a 200 status does NOT mean success, TOTVS returns business errors this way. */
function extractFaultMessage(xml: string): string | null {
  const faultMatch = xml.match(/<(?:[\w]+:)?Fault[^>]*>([\s\S]*?)<\/(?:[\w]+:)?Fault>/i);
  if (!faultMatch) return null;
  const body = faultMatch[1];
  const stringMatch = body.match(/<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i);
  if (stringMatch) return stringMatch[1].trim();
  const messageMatch = body.match(/<Message>([\s\S]*?)<\/Message>/i);
  return messageMatch ? messageMatch[1].trim() : "TOTVS retornou um erro SOAP (Fault) sem detalhes.";
}

export const soapService = {
  /**
   * Runs the request. Unless the method IS the auth handshake itself, this
   * always performs 1º AutenticaAcesso -> 2º CheckServiceActivity first, per
   * the required TOTVS call order, before dispatching the real operation.
   */
  async execute(request: SoapRequest, organizationId: string, userId?: string): Promise<SoapResponse> {
    if (request.method === "AUTENTICAACESSO" || request.method === "CHECKSERVICEACTIVITY") {
      return this.dispatch(request, organizationId, userId);
    }
    // A successful handshake is remembered for a few minutes per TBC + credentials + ws
    // (lib/soap-auth-cache.ts), so back-to-back executions skip the 2 extra round trips.
    const authKey = soapAuthCacheKey(request.tbc, request.wsName);
    if (!(await isSoapAuthCached(authKey))) {
      await this.authenticate(request.tbc, request.wsName, organizationId, userId);
      await rememberSoapAuth(authKey);
    }
    try {
      return await this.dispatch(request, organizationId, userId);
    } catch (error) {
      // Credentials rejected now (password changed on the RM side, user blocked…): drop the cached
      // handshake so the next call authenticates for real and reports the actual reason.
      if (/Autenticação HTTP rejeitada|HTTP 401|HTTP 403/.test((error as Error).message)) await forgetSoapAuth(authKey);
      throw error;
    }
  },

  /** "Testar conexão": 1º the service WSDL is published, 2º AutenticaAcesso, 3º CheckServiceActivity. */
  async testConnection(
    tbc: TbcCredentials,
    wsName: WsName,
    organizationId: string,
    userId?: string,
    options: { followRedirects?: boolean } = {}
  ): Promise<void> {
    await this.checkWsdl(tbc, wsName, organizationId, options);
    await this.authenticate(tbc, wsName, organizationId, userId, options);
  },

  /** GET {ws}/MEX?wsdl, without credentials: tells a wrong link/unpublished service apart from a wrong password. */
  async checkWsdl(tbc: TbcCredentials, wsName: WsName, organizationId: string, options: { followRedirects?: boolean } = {}): Promise<void> {
    const linkProblem = tbcLinkProblem(tbc.link);
    if (linkProblem) throw new Error(linkProblem);
    const config = await getIntegrationConfig(organizationId, "SOAP");
    const url = soapUrl(tbc, wsName, "MEX?wsdl");
    const step = `WSDL ${url.slice(tbc.link.replace(/\/+$/, "").length)}`;
    let body: string;
    try {
      const response = await axios.get(url, {
        timeout: config.timeoutMs,
        responseType: "text",
        ...(options.followRedirects === false ? { maxRedirects: 0 } : {}),
      });
      body = String(response.data);
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      throw new Error(`${step}: ${status ? `HTTP ${status}` : (error as Error).message}. Verifique o link do TBC.`);
    }
    if (!body.includes("definitions")) {
      throw new Error(`${step}: o endereço respondeu, mas não é um serviço do TOTVS. Verifique o link do TBC.`);
    }
  },

  /** 1º AutenticaAcesso, 2º CheckServiceActivity — required before any other TOTVS call. */
  async authenticate(
    tbc: TbcCredentials,
    wsName: WsName,
    organizationId: string,
    userId?: string,
    options: { followRedirects?: boolean } = {}
  ): Promise<void> {
    // Says which step and path failed; the error object (and its class) is kept.
    const step = (method: SoapMethod, xml: string) =>
      this.dispatch({ tbc, wsName, method, xml, followRedirects: options.followRedirects }, organizationId, userId).catch((error: Error) => {
        const label = method === "AUTENTICAACESSO" ? "Autenticação" : "Verificação do serviço";
        error.message = `${label} (${wsName}/${soapUrlPort(wsName, method)}): ${error.message}`;
        throw error;
      });

    const authRes = await step("AUTENTICAACESSO", "<AutenticaAcesso />");
    // AutenticaAcessoResult / CheckServiceActivityResult are plain scalars (not XML-in-string
    // like GetSchema/ReadRecord's *Result), so read the extracted text directly rather than jsonResponse.
    const authResult = authRes.xmlResponse.trim();
    if (!authResult || authResult === "0" || authResult.toLowerCase() === "false") {
      throw new Error(`Falha na autenticação no TBC (${wsName}): verifique usuário e senha cadastrados.`);
    }

    const activityRes = await step("CHECKSERVICEACTIVITY", "<CheckServiceActivity />");
    const active = activityRes.xmlResponse.trim().toLowerCase();
    if (active !== "true" && active !== "1") {
      throw new Error(`Serviço TOTVS (${wsName}) inativo ou indisponível para o TBC informado.`);
    }
  },

  /** Low-level HTTP dispatch — no auth handshake. Only call directly for AUTENTICAACESSO/CHECKSERVICEACTIVITY. */
  async dispatch(request: SoapRequest, organizationId: string, userId?: string): Promise<SoapResponse> {
    const startTime = Date.now();
    // Per-organization policy (Integrações > Configurações); a caller-supplied timeout (the SOAP
    // builder's field) is honoured but clamped to the platform bounds.
    const config = await getIntegrationConfig(organizationId, "SOAP");
    const timeout = clampTimeout(request.timeout, config.timeoutMs);
    const maxRetries = NON_IDEMPOTENT.has(request.method) ? 1 : config.maxRetries;
    const retryDelay = config.retryDelayMs;

    const envelope = buildSoapEnvelope(request.xml, request.context);
    const soapAction = resolveSoapAction(request.wsName, request.method);
    // Also protects links saved before the schema started rejecting cloud-metadata / link-local hosts.
    const linkProblem = tbcLinkProblem(request.tbc.link);
    if (linkProblem) throw new Error(linkProblem);
    let url = soapUrl(request.tbc, request.wsName, soapUrlPort(request.wsName, request.method));
    // Single choke point where a TBC password leaves the server: stored passwords are encrypted at
    // rest (lib/secret-box) and only decrypted here, in memory, to build the RM's Basic auth header.
    // Legacy plain-text values (and passwords typed in the "testar conexão" form) pass through as-is.
    const authHeader =
      "Basic " + Buffer.from(`${request.tbc.user}:${decryptSecret(request.tbc.password)}`).toString("base64");
    let lastError: Error | null = null;
    let lastErrorKind: ErrorKind = "unknown";
    // Raw response of the failed attempt (e.g. the SOAP Fault), kept for the log's xmlResponse.
    let lastResponseXml: string | null = null;

    const post = () =>
      axios.post(url, envelope, {
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
          SOAPAction: soapAction,
          Authorization: authHeader,
        },
        timeout,
        responseType: "text",
        ...(request.followRedirects === false ? { maxRedirects: 0 } : {}),
      });
    // Some RM hosts answer CheckServiceActivity only on the /IRMSServer address: when the service
    // port has nothing (404 or empty body), that one is tried before reporting a failure.
    const send = async () => {
      if (request.method !== "CHECKSERVICEACTIVITY") return post();
      try {
        const response = await post();
        if (String(response.data ?? "").trim()) return response;
      } catch (error) {
        if (!(axios.isAxiosError(error) && error.response?.status === 404)) throw error;
      }
      url = soapUrl(request.tbc, request.wsName, "IRMSServer");
      return post();
    };

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await withSpan(
          `soap ${request.method}`,
          { "integration": "SOAP", "soap.method": request.method, "soap.ws": request.wsName, "tbc.id": request.tbc.id ?? "", attempt },
          send
        );

        const duration = Date.now() - startTime;
        const xmlResponse = response.data as string;

        const faultMessage = extractFaultMessage(xmlResponse);
        if (faultMessage) {
          lastResponseXml = xmlResponse;
          throw new SoapFaultError(faultMessage);
        }

        const extractedXml = extractSoapResponse(xmlResponse, request.method);
        // Some TOTVS versions answer a denied ReadView/ReadRecord/GetSchema with HTTP 200 and the
        // error as the plain-text *Result instead of a Fault — treat that as the failure it is.
        if (!extractedXml.trimStart().startsWith("<") && isPermissionDeniedMessage(extractedXml)) {
          lastResponseXml = xmlResponse;
          throw new SoapFaultError(extractedXml.trim());
        }
        const jsonResponse = xmlParser.parse(extractedXml) as Record<string, unknown>;

        await this.log(request, envelope, xmlResponse, jsonResponse, response.status, duration, null, organizationId, userId);

        return {
          xmlResponse: extractedXml,
          jsonResponse,
          duration,
          status: response.status,
        };
      } catch (caught) {
        let error = caught;
        // TOTVS (WCF) sends a SOAP Fault with HTTP 500: a business answer, not a transport failure.
        if (axios.isAxiosError(caught) && caught.response?.status === 500 && typeof caught.response.data === "string") {
          const faultMessage = extractFaultMessage(caught.response.data);
          if (faultMessage) {
            lastResponseXml = caught.response.data;
            error = new SoapFaultError(faultMessage);
          }
        }
        lastError = error as Error;

        if (error instanceof SoapFaultError) {
          lastErrorKind = isPermissionDeniedMessage(error.message) ? "permission" : "fault";
          logger.warn("SOAP fault (business error, not retried)", {
            wsName: request.wsName,
            method: request.method,
            error: error.message,
          });
          break;
        }

        // 3xx only reaches here when redirects were refused (`followRedirects: false`) or exhausted.
        if (axios.isAxiosError(error) && error.response && error.response.status >= 300 && error.response.status < 500) {
          lastErrorKind = classifyError(error);
          lastResponseXml = typeof error.response.data === "string" ? error.response.data : null;
          lastError = new Error(
            error.response.status === 401
              ? `Autenticação HTTP rejeitada pelo TOTVS (usuário/senha do TBC inválidos) [${request.wsName}]`
              : error.response.status === 403
                ? `TOTVS recusou o acesso (HTTP 403) [${request.wsName}]`
                : error.response.status < 400
                  ? `O link do TBC redireciona (HTTP ${error.response.status}) — informe o endereço final do servidor [${request.wsName}]`
                  : `TOTVS retornou HTTP ${error.response.status} (não retentado): ${error.message}`
          );
          logger.warn("SOAP request rejected by TOTVS (client error, not retried)", {
            wsName: request.wsName,
            method: request.method,
            status: error.response.status,
          });
          break;
        }

        lastErrorKind = classifyError(error);
        logger.warn(`SOAP attempt ${attempt}/${maxRetries} failed`, {
          wsName: request.wsName,
          method: request.method,
          error: (error as Error).message,
        });

        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelay * attempt));
        }
      }
    }

    const duration = Date.now() - startTime;
    const entity = extractEntityName(request.xml);
    const rawErrorMsg = lastError?.message || "Unknown error";
    // Prefixed so the activity log (Rastreamento de Atividades) and the notification say plainly
    // that this was an access-profile problem on the TOTVS side, and for which Data Server.
    const errorMsg =
      lastErrorKind === "permission"
        ? `O usuário "${request.tbc.user}" do TBC não possui permissão para acessar ${
            entity ? `o ${entity.type === "process" ? "processo" : "Data Server"} "${entity.name}"` : "o recurso solicitado"
          } no TOTVS. Detalhe: ${rawErrorMsg}`
        : rawErrorMsg;
    const logId = await this.log(request, envelope, lastResponseXml, null, 0, duration, errorMsg, organizationId, userId, lastErrorKind);

    // Only for user-initiated calls — internal/scheduled dispatches (no userId, e.g. backups)
    // are already covered by their own caller's failure notification, avoiding duplicate alerts.
    if (userId) {
      const notification = buildSoapCallFailedNotification({
        method: request.method,
        wsName: request.wsName,
        sourceLabel: WS_NAME_LABELS[request.wsName],
        errorMessage: errorMsg,
        errorKind: lastErrorKind,
        clientId: request.tbc.clientId,
        clientName: request.tbc.clientName,
        tbcName: request.tbc.name,
        logId: logId ?? undefined,
        url,
        entityType: entity?.type,
        entityName: entity?.name,
      });
      await notificationService.create({ organizationId, userId, ...notification });
    }

    if (lastErrorKind === "permission") throw new SoapPermissionDeniedError(errorMsg, entity?.name);
    throw new Error(errorMsg);
  },

  async getSchema(tbc: TbcCredentials, wsName: WsName, organizationId: string, context?: SoapRequest["context"]): Promise<SoapResponse> {
    return this.execute(
      {
        tbc,
        wsName,
        method: "GETSCHEMA",
        xml: "<GetSchema />",
        context,
      },
      organizationId
    );
  },

  async log(
    request: SoapRequest,
    requestXml: string,
    xmlResponse: string | null | undefined,
    jsonResponse: Record<string, unknown> | null | undefined,
    status: number,
    duration: number,
    error: string | null | undefined,
    organizationId: string,
    userId?: string,
    errorKind?: ErrorKind
  ): Promise<string | null> {
    try {
      const created = await prisma.soapLog.create({
        data: {
          organizationId,
          userId,
          // Denormalized so the dashboard groups calls by client/TBC without joining on the link.
          clientId: request.tbc.clientId,
          tbcId: request.tbc.id,
          errorKind: error ? (errorKind ?? "unknown") : null,
          dataserver: request.tbc.link,
          process: request.wsName,
          method: request.method,
          // The full enveloped request actually sent over the wire (including the injected
          // <Contexto> and SOAP wrapper) — NOT request.xml, which is only the bare method body
          // the caller built before Contexto injection.
          xmlRequest: requestXml,
          xmlResponse,
          jsonResponse: jsonResponse === null ? Prisma.JsonNull : (jsonResponse as Prisma.InputJsonValue | undefined),
          status,
          duration,
          error,
          context: request.context as Prisma.InputJsonValue | undefined,
        },
      });
      return created.id;
    } catch (logError) {
      logger.error("Failed to save SOAP log", { error: logError });
      return null;
    }
  },

  async saveTemplate(data: {
    userId?: string;
    name: string;
    description?: string;
    dataserver?: string;
    process?: string;
    method?: SoapMethod;
    xmlTemplate?: string;
    context?: Record<string, unknown>;
  }, organizationId: string) {
    return prisma.soapTemplate.create({
      data: { ...data, organizationId, context: data.context as Prisma.InputJsonValue | undefined },
    });
  },

  async getTemplates(organizationId: string, userId?: string) {
    const where = userId ? { organizationId, userId, deletedAt: null } : { organizationId, deletedAt: null };
    return prisma.soapTemplate.findMany({
      where,
      orderBy: { name: "asc" },
    });
  },

  async toggleFavorite(id: string, userId: string, organizationId: string, data: {
    name: string;
    dataserver?: string;
    process?: string;
    method?: SoapMethod;
    xml?: string;
    context?: Record<string, unknown>;
  }) {
    const existing = await prisma.soapFavorite.findFirst({
      where: { userId, organizationId, dataserver: data.dataserver, process: data.process, method: data.method },
    });

    if (existing) {
      await prisma.soapFavorite.delete({ where: { id: existing.id } });
      return false;
    }

    await prisma.soapFavorite.create({
      data: { userId, organizationId, ...data, context: data.context as Prisma.InputJsonValue | undefined },
    });
    return true;
  },

  async getFavorites(userId: string, organizationId: string) {
    return prisma.soapFavorite.findMany({
      where: { userId, organizationId },
      orderBy: { createdAt: "desc" },
    });
  },

  async deleteTemplate(id: string, organizationId: string) {
    await prisma.soapTemplate.update({ where: { id, organizationId }, data: { deletedAt: new Date() } });
  },

  async deleteFavorite(id: string, userId: string, organizationId: string) {
    await prisma.soapFavorite.delete({ where: { id, userId, organizationId } });
  },
};
