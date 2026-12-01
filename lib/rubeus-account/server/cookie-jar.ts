/** Minimal in-memory cookie jar for the server-side Rubeus login chain (HTTPS only, paths ignored). */

export interface StoredCookie {
  name: string
  value: string
  domain: string
  /** No `Domain` attribute: sent only to the exact host that set it. */
  hostOnly: boolean
}

const PUBLIC_SUFFIXES = new Set(["br", "com", "com.br"])

const matches = (cookie: StoredCookie, host: string) =>
  host === cookie.domain || (!cookie.hostOnly && host.endsWith(`.${cookie.domain}`))

function parseSetCookie(line: string, host: string): { cookie: StoredCookie; expired: boolean } | null {
  const [pair, ...attributes] = line.split(";")
  const eq = pair.indexOf("=")
  if (eq <= 0) return null
  const name = pair.slice(0, eq).trim()
  const value = pair.slice(eq + 1).trim()
  if (!name) return null

  let domain = host
  let hostOnly = true
  let maxAge: number | undefined
  let expires: number | undefined
  for (const attribute of attributes) {
    const at = attribute.indexOf("=")
    const key = (at < 0 ? attribute : attribute.slice(0, at)).trim().toLowerCase()
    const attr = at < 0 ? "" : attribute.slice(at + 1).trim()
    if (key === "domain" && attr) {
      domain = attr.replace(/^\./, "").toLowerCase()
      hostOnly = false
    } else if (key === "max-age" && /^-?\d+$/.test(attr)) maxAge = Number(attr)
    else if (key === "expires" && !Number.isNaN(Date.parse(attr))) expires = Date.parse(attr)
  }
  // A host may only set cookies for itself or a parent domain, never for a public suffix.
  if (!hostOnly && (PUBLIC_SUFFIXES.has(domain) || (host !== domain && !host.endsWith(`.${domain}`)))) return null

  // Max-Age wins over Expires.
  const expired = !value || (maxAge !== undefined ? maxAge <= 0 : expires !== undefined && expires <= Date.now())
  return { cookie: { name, value, domain, hostOnly }, expired }
}

export class CookieJar {
  private cookies: StoredCookie[]

  constructor(initial: StoredCookie[] = []) {
    this.cookies = initial.map((c) => ({ ...c }))
  }

  /** Stores the `Set-Cookie` headers of a response received from `url`. */
  absorb(url: string, setCookie: string | string[] | undefined) {
    const host = new URL(url).hostname
    for (const line of [setCookie ?? []].flat()) {
      const parsed = parseSetCookie(line, host)
      if (!parsed) continue
      const { cookie, expired } = parsed
      this.cookies = this.cookies.filter((c) => !(c.name === cookie.name && c.domain === cookie.domain))
      if (!expired) this.cookies.push(cookie)
    }
  }

  /** Cookies that would be sent to `url`. */
  forUrl(url: string): StoredCookie[] {
    const host = new URL(url).hostname
    return this.cookies.filter((c) => matches(c, host)).map((c) => ({ ...c }))
  }

  header(url: string): string {
    return this.forUrl(url)
      .map((c) => `${c.name}=${c.value}`)
      .join("; ")
  }

  /** Value of a cookie visible to `url` (name compared case-insensitively). */
  get(url: string, name: string): string | undefined {
    const wanted = name.toLowerCase()
    return this.forUrl(url).findLast((c) => c.name.toLowerCase() === wanted)?.value
  }
}
