/** Pure URL rules of the Rubeus hosts: used by the server and by the forms. */

/** Hostname of a CRM link as typed in the client registry (scheme, path and case don't matter). */
export function crmHost(link: string | null | undefined): string | null {
  const value = link?.trim()
  if (!value) return null
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function isAllowedRubeusUrl(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== "https:" || parsed.port || parsed.username || parsed.password) return false
  const host = parsed.hostname
  // Anything under Rubeus' own domains (e.g. crmunasp.rubeus.com.br). Never "contains rubeus":
  // anyone can register such a name, and tokens and sessions are sent to these hosts.
  return host === "admin.portal.apprbs.com.br" || /^([a-z0-9-]+\.)*(apprubeus|rubeus)\.com\.br$/.test(host)
}
