/** Rules shared by the "Inscrições e matrículas" tools. The ones that read a single process
 *  ("Comparar processos", "Testes automatizados", the per-etapa actions) require the portal AND one
 *  of its processes; the others take several of each, with the processes optional. */

export const PORTAL_REQUIRED_MESSAGE = "Selecione o portal"
export const PROCESS_REQUIRED_MESSAGE = "Selecione o processo seletivo"
export const PROCESS_MISMATCH_MESSAGE = "O processo seletivo não pertence ao portal selecionado"

const ID_PATTERN = /^\d+$/

/** Server-side check of the pair; returns the message to answer with, or `null` when both are ids. */
export function portalProcessError(idPortal: string | undefined, idPs: string | undefined): string | null {
  if (!ID_PATTERN.test(idPortal?.trim() ?? "")) return PORTAL_REQUIRED_MESSAGE
  if (!ID_PATTERN.test(idPs?.trim() ?? "")) return PROCESS_REQUIRED_MESSAGE
  return null
}

/** Rubeus doesn't always say which portal a process belongs to — only a clear mismatch is refused. */
export function belongsToPortal(processPortalId: string | undefined, idPortal: string): boolean {
  return !processPortalId || processPortalId.trim() === idPortal.trim()
}

/** Text under a disabled run button: which required fields are still empty (`null` = none). */
export function missingFieldsMessage(fields: [label: string, filled: boolean][]): string | null {
  const missing = fields.filter(([, filled]) => !filled).map(([label]) => label)
  if (missing.length === 0) return null
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} e ${missing.at(-1)}`
  return `Para continuar, informe: ${list}.`
}
