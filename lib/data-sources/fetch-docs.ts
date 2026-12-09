import { safeHttpGet } from "@/lib/url-safety.server";

const TIMEOUT_MS = 20_000;
const SUPPORTED_TYPES = /^(text\/html|text\/plain|application\/xhtml\+xml)/i;
// Says what we are, so a site owner can allow (or refuse) the app. Never a browser's identity.
const HEADERS = { "User-Agent": "integracao-totvs-docs/1.0", Accept: "text/html,application/xhtml+xml,text/plain;q=0.9" };

/** The site refuses automated downloads (e.g. TDN behind Cloudflare). We don't work around it: the
 *  assistant consults that site through the AI provider's web search instead. */
export class BlockedDownloadError extends Error {}

/**
 * Downloads one documentation page for the AI knowledge base. The SSRF guard (private/metadata
 * hosts, redirect re-validation, 5 MB cap) lives in `safeHttpGet`; this adds the status and content
 * type checks and turns transport errors into messages a user can act on.
 */
export async function fetchDocPage(url: string): Promise<string> {
  let response;
  try {
    response = await safeHttpGet(url, { timeout: TIMEOUT_MS, headers: HEADERS });
  } catch (error) {
    const message = (error as Error).message ?? "";
    if (/maxContentLength|exceeded/i.test(message)) throw new Error("Página maior que o limite de 5 MB");
    if (/timeout/i.test(message)) throw new Error("O site demorou demais para responder");
    if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET/i.test(message)) throw new Error("Não foi possível conectar ao site");
    throw new Error(message || "Falha ao baixar a página");
  }
  // `cf-mitigated` marks a Cloudflare challenge page, whatever the status.
  if (response.status === 403 || response.headers["cf-mitigated"]) {
    throw new BlockedDownloadError(`O site não permite download automático (HTTP ${response.status})`);
  }
  if (response.status === 401) throw new Error("A página exige login (HTTP 401). Só documentação pública pode ser lida.");
  if (response.status >= 400) throw new Error(`O site respondeu com erro HTTP ${response.status}`);
  const contentType = String(response.headers["content-type"] ?? "");
  if (!SUPPORTED_TYPES.test(contentType)) throw new Error("O link não é uma página HTML ou de texto");
  return typeof response.data === "string" ? response.data : String(response.data);
}
