/** The page link handed to the client: the token rides in the fragment, which browsers never send.
 *  Client-safe (no node:crypto) — the manager builds it in the browser from `window.location.origin`. */
export function buildShareUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/s#${token}`;
}
