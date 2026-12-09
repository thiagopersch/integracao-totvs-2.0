import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import axios, { type AxiosResponse } from "axios";
import { isPrivateHost, normalizeHost } from "@/lib/url-safety";

const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);
const MAX_REDIRECTS = 5;

/**
 * Validates a user-supplied URL that the SERVER is about to open (PS public form, reachability
 * test): http(s) only, no credentials in the URL, a plain web port, and a host that is neither
 * literally nor — after DNS resolution — an internal/loopback/link-local/metadata address.
 * Resolution is checked here, not at connect time, so DNS rebinding is narrowed but not eliminated.
 */
export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Link inválido");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("O link deve começar com http:// ou https://");
  if (url.username || url.password) throw new Error("O link não pode conter usuário ou senha");
  if (!ALLOWED_PORTS.has(url.port)) throw new Error("Porta não permitida para este link");

  const host = normalizeHost(url.hostname);
  if (isPrivateHost(host)) throw new Error("Endereços internos não são permitidos neste link");

  if (!isIP(host)) {
    let addresses: { address: string }[];
    try {
      addresses = await lookup(host, { all: true });
    } catch {
      throw new Error("Não foi possível resolver o endereço do link");
    }
    if (addresses.length === 0 || addresses.some((a) => isPrivateHost(a.address))) {
      throw new Error("Endereços internos não são permitidos neste link");
    }
  }
  return url;
}

/**
 * GET that follows redirects by hand, re-validating every hop with `assertPublicHttpUrl`
 * (axios would follow a redirect into the internal network on its own).
 */
export async function safeHttpGet(raw: string, options: { timeout: number; headers?: Record<string, string> }): Promise<AxiosResponse> {
  let current = (await assertPublicHttpUrl(raw)).toString();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await axios.get(current, {
      timeout: options.timeout,
      headers: options.headers,
      maxRedirects: 0,
      validateStatus: () => true,
      responseType: "text",
      maxContentLength: 5 * 1024 * 1024,
    });
    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && typeof location === "string") {
      current = (await assertPublicHttpUrl(new URL(location, current).toString())).toString();
      continue;
    }
    return response;
  }
  throw new Error("Redirecionamentos demais");
}
