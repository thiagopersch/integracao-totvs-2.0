/**
 * Hostname checks that keep server-side requests away from cloud metadata and internal endpoints.
 * Pure functions (no Node imports), so zod schemas shared with client forms can use them too.
 *
 * Two levels:
 *  - `isMetadataHost`: link-local / cloud-metadata targets. Never legitimate, for any integration.
 *  - `isPrivateHost`: also loopback and private ranges. Right for public web pages (the PS form);
 *    wrong for on-premise TBCs, which live on the customer's internal network (accepted risk, see
 *    docs/auditoria-2026-10.md).
 */

/** Parses an http(s) link, also accepting stored scheme-less values ("host:port/path"). */
export function parseLink(link: string): URL | null {
  const value = link.trim()
  if (!value) return null
  try {
    return new URL(value.includes("://") ? value : `http://${value}`)
  } catch {
    return null
  }
}

function ipv4Octets(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!m) return null
  const octets = m.slice(1).map(Number)
  return octets.every((n) => n <= 255) ? octets : null
}

/** `[::ffff:a9fe:a9fe]` (how `URL` prints an IPv4-mapped address) → `169.254.169.254`. */
function unmapIPv4(host: string): string {
  const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host)
  if (!m) return host
  const hi = parseInt(m[1], 16)
  const lo = parseInt(m[2], 16)
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
}

/** Lowercase hostname without brackets or a trailing dot, IPv4-mapped IPv6 unwrapped. */
export function normalizeHost(hostname: string): string {
  const bare = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
  return unmapIPv4(bare)
}

const METADATA_NAMES = new Set([
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "instance-data.ec2.internal",
])

/** Link-local (169.254/16, fe80::/10), 0.0.0.0/8 and the well-known cloud metadata names/addresses. */
export function isMetadataHost(hostname: string): boolean {
  const host = normalizeHost(hostname)
  if (METADATA_NAMES.has(host)) return true
  const v4 = ipv4Octets(host)
  if (v4) return (v4[0] === 169 && v4[1] === 254) || v4[0] === 0
  if (host.includes(":")) {
    return host === "::" || /^fe[89ab][0-9a-f]:/.test(host) || host === "fd00:ec2::254"
  }
  return false
}

/** Everything in `isMetadataHost` plus loopback, private, CGNAT, unique-local and internal-looking names. */
export function isPrivateHost(hostname: string): boolean {
  const host = normalizeHost(hostname)
  if (isMetadataHost(host)) return true
  const v4 = ipv4Octets(host)
  if (v4) {
    const [a, b] = v4
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    )
  }
  if (host.includes(":")) return host === "::1" || /^f[cd][0-9a-f]{2}:/.test(host)
  if (!host.includes(".")) return true // single-label names ("localhost", "intranet") resolve inside the network
  return /\.(localhost|local|internal|lan|home\.arpa|corp|intranet)$/.test(host)
}

/** Message for a TBC link that points at cloud metadata / link-local, or null when it is fine. */
export function tbcLinkProblem(link: string): string | null {
  const url = parseLink(link)
  if (!url) return "Link inválido"
  return isMetadataHost(url.hostname)
    ? "Este endereço (metadados/link-local) não pode ser usado como link de TBC"
    : null
}

/**
 * Non-blocking warning shown next to a saved TBC link: an internal address that a cloud-hosted
 * server can't reach, or plain HTTP carrying the TBC credentials over the internet.
 */
export function tbcLinkWarning(link: string): { label: string; message: string } | null {
  const url = parseLink(link)
  if (!url) return null
  if (isPrivateHost(url.hostname)) {
    return {
      label: "Rede interna",
      message:
        "Endereço de rede interna: só funciona se o servidor da aplicação estiver nessa rede. A hospedagem na nuvem (Vercel) não alcança.",
    }
  }
  if (url.protocol === "http:") {
    return {
      label: "Sem HTTPS",
      message: "Usuário e senha do TBC trafegam sem criptografia pela internet. Prefira um link https://.",
    }
  }
  return null
}
