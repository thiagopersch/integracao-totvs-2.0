/** "Chrome no macOS" from a user agent: enough to recognize one's own devices. */
export function deviceLabel(userAgent: string | null | undefined, channel: string): string {
  if (channel === "mobile") return "Aplicativo do celular"
  const ua = userAgent ?? ""
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null
  const system = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null
  if (browser && system) return `${browser} no ${system}`
  return browser ?? system ?? "Aparelho não identificado"
}
