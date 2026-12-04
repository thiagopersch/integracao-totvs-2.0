/** The ficha automation drives a real Chromium and keeps it open between Server Action calls, so it
 *  only works on a long-lived server (local `next dev` or Docker) — never on Vercel's functions. */
export const AUTOMATION_UNAVAILABLE_MESSAGE =
  "O preenchimento automático não está disponível neste ambiente: ele precisa de um navegador no servidor. Rode a aplicação localmente ou em Docker para usá-lo. Os testes de estrutura funcionam normalmente."

export function automationUnavailableReason(env: Record<string, string | undefined> = process.env): string | null {
  if (env.PLAYWRIGHT_CHROMIUM_PATH) return null
  return env.VERCEL ? AUTOMATION_UNAVAILABLE_MESSAGE : null
}
