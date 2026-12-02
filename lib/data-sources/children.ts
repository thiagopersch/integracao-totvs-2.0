/** Total pages per source (the link itself plus its children). Keeps a sync to a handful of requests. */
export const MAX_PAGES = 20;

const SKIP_EXTENSIONS = /\.(pdf|png|jpe?g|gif|svg|webp|ico|zip|rar|7z|docx?|xlsx?|pptx?|csv|xml|json|js|css|mp4|mp3)$/i;
const SKIP_PATHS = /\/(login|logout|dologin|signup|plugins|download|attachments|rest|admin|users)(\/|$)/i;

/** Origin + path (+ `pageId`, the Confluence page identity) — the key used to dedupe pages. */
export function pageKey(raw: string): string | null {
  try {
    const url = new URL(raw);
    url.hash = "";
    const pageId = url.searchParams.get("pageId");
    const search = pageId ? `?pageId=${encodeURIComponent(pageId)}` : "";
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
    return `${url.origin}${path}${search}`;
  } catch {
    return null;
  }
}

/**
 * Picks the child pages worth following from a page's links: same origin, same path prefix (the
 * directory of the root link, e.g. `/display/public/framework/`), no files, no duplicates, never the
 * root itself. One level only — the caller does not recurse.
 */
export function pickChildLinks(rootUrl: string, links: string[], max: number = MAX_PAGES - 1): string[] {
  let root: URL;
  try {
    root = new URL(rootUrl);
  } catch {
    return [];
  }
  const prefix = root.pathname.slice(0, root.pathname.lastIndexOf("/") + 1) || "/";
  const rootKey = pageKey(rootUrl);
  const seen = new Set<string>(rootKey ? [rootKey] : []);
  const picked: string[] = [];

  for (const link of links) {
    if (picked.length >= max) break;
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      continue;
    }
    if (url.origin !== root.origin) continue;
    if (!url.pathname.startsWith(prefix)) continue;
    if (SKIP_EXTENSIONS.test(url.pathname) || SKIP_PATHS.test(url.pathname)) continue;
    // A query other than Confluence's pageId usually means a filter, sort or action link.
    if (url.search && !url.searchParams.has("pageId")) continue;
    const key = pageKey(link);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    picked.push(key);
  }
  return picked;
}
