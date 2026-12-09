// Which sites the AI provider's web search may read for data sources that refuse downloads.

const MAX_HOSTS = 64;

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Distinct domains of the links, as the providers' domain filters expect them (no scheme or path). */
export function webHosts(links: string[]): string[] {
  const hosts = links.flatMap((link) => {
    try {
      return [bare(new URL(link).hostname)];
    } catch {
      return [];
    }
  });
  return [...new Set(hosts)].slice(0, MAX_HOSTS);
}

/** True for one of `hosts` or a subdomain of it. */
export function isAllowedHost(host: string, hosts: string[]): boolean {
  const value = bare(host);
  return hosts.some((allowed) => value === allowed || value.endsWith(`.${allowed}`));
}
