import { safeHttpGet } from "@/lib/url-safety.server";

const TIMEOUT_MS = 20_000;
const SUPPORTED_TYPES = /^(text\/html|text\/plain|application\/xhtml\+xml)/i;

/**
 * Downloads one documentation page for the AI knowledge base. The SSRF guard (private/metadata
 * hosts, redirect re-validation, 5 MB cap) lives in `safeHttpGet`; this adds the status and content
 * type checks and turns transport errors into messages a user can act on.
 */
export async function fetchDocPage(url: string): Promise<string> {
  let response;
  try {
    response = await safeHttpGet(url, { timeout: TIMEOUT_MS });
  } catch (error) {
    const message = (error as Error).message ?? "";
    if (/maxContentLength|exceeded/i.test(message)) throw new Error("Página maior que o limite de 5 MB");
    if (/timeout/i.test(message)) throw new Error("O site demorou demais para responder");
    if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET/i.test(message)) throw new Error("Não foi possível conectar ao site");
    throw new Error(message || "Falha ao baixar a página");
  }
  // Bot protection (e.g. TDN behind Cloudflare). We don't disguise the client: the user provides the content.
  if (response.status === 401 || response.status === 403) {
    throw new Error(`O site bloqueou o download automático (HTTP ${response.status}). Edite a fonte, escolha “Colar ou enviar arquivo” e informe o conteúdo.`);
  }
  if (response.status >= 400) throw new Error(`O site respondeu com erro HTTP ${response.status}`);
  const contentType = String(response.headers["content-type"] ?? "");
  if (!SUPPORTED_TYPES.test(contentType)) throw new Error("O link não é uma página HTML ou de texto");
  return typeof response.data === "string" ? response.data : String(response.data);
}
