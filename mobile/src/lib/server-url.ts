/**
 * Server address typed on the login screen. Without a scheme https is assumed, except for local
 * network addresses (192.168.x.x:3000 is a dev server on the Mac, which has no https). Plain http is
 * only accepted for those local addresses (the app never sends a password in clear text over the internet).
 */

export type ServerUrlResult = { ok: true; url: string } | { ok: false; error: string }

const PRIVATE_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|[a-z0-9-]+\.local)$/i

export function isPrivateHost(host: string): boolean {
  return PRIVATE_HOST.test(host)
}

export function normalizeServerUrl(input: string): ServerUrlResult {
  const raw = input.trim()
  if (!raw) return { ok: false, error: "Informe o endereço do servidor" }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
  const bareHost = raw.split(/[/:?#]/)[0]
  const withScheme = hasScheme ? raw : `${isPrivateHost(bareHost) ? "http" : "https"}://${raw}`
  const match = /^(https?):\/\/([^/?#:]+|\[[^\]]+\])(:\d{1,5})?(\/[^?#]*)?/i.exec(withScheme)
  if (!match) return { ok: false, error: "Endereço inválido. Ex.: https://perschtech.vercel.app" }
  const scheme = match[1].toLowerCase()
  const host = match[2].toLowerCase()
  const port = match[3] ?? ""
  if (!/^(\[[0-9a-f:]+\]|[a-z0-9.-]+)$/i.test(host) || host.startsWith(".") || host.endsWith(".")) {
    return { ok: false, error: "Endereço inválido. Ex.: https://perschtech.vercel.app" }
  }
  if (scheme === "http" && !isPrivateHost(host)) {
    return { ok: false, error: "Use https:// — http só é aceito para servidores locais de desenvolvimento" }
  }
  const path = (match[4] ?? "").replace(/\/+$/, "")
  return { ok: true, url: `${scheme}://${host}${port}${path}` }
}

/**
 * In development (Expo Go), the address of the Mac that served the app: Metro's host
 * ("192.168.1.41:8081") with the web system's port. Null when it is not a local address.
 */
export function devServerFromHostUri(hostUri: string | null | undefined, port = 3000): string | null {
  if (!hostUri) return null
  const host = hostUri.replace(/^[a-z]+:\/\//i, "").split(/[:/]/)[0]
  if (!host || !isPrivateHost(host)) return null
  return `http://${host}:${port}`
}
