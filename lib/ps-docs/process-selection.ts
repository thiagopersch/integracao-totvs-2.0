import type { PortalProcessRef } from "./types"

/** Multi selection of portals and selective processes. A process is kept as `idPortal:idPs` because
 *  every Rubeus read needs to know which portal each picked process belongs to. */

export interface PortalProcessPair {
  idPortal: string
  idPs: string
}

/** One portal's active processes, as loaded for the "Processo seletivo" field. */
export interface PortalProcessList {
  idPortal: string
  processes: { id: string; identifier?: string; name: string }[]
  /** Why this portal's list couldn't be read. */
  error?: string
}

/**
 * The single-portal view of a `listPortalsSelectiveProcesses` result (the one action that lists
 * processes, for one portal or many): its processes sorted by name, and the error to show, if any.
 */
export function onePortalProcesses(
  res: { success: true; results: PortalProcessList[] } | { success: false; error: string }
): { processes: PortalProcessRef[]; error?: string } {
  if (!res.success) return { processes: [], error: res.error }
  const list = res.results[0]
  const processes = (list?.processes ?? [])
    .map((p) => ({ id: p.id, identifier: p.identifier ?? p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
  return { processes, error: list?.error }
}

export const PROCESS_KEY_PATTERN = /^\d+:\d+$/

export const processKey = (idPortal: string | number, idPs: string | number) => `${idPortal}:${idPs}`

export function parseProcessKeys(keys: string[]): PortalProcessPair[] {
  return keys.flatMap((key) => {
    if (!PROCESS_KEY_PATTERN.test(key)) return []
    const [idPortal, idPs] = key.split(":")
    return [{ idPortal, idPs }]
  })
}

/** Drops the processes of portals that are no longer selected. */
export function pruneByPortals(keys: string[], idPortals: string[]): string[] {
  const selected = new Set(idPortals)
  return keys.filter((key) => selected.has(key.split(":")[0]))
}

/** `idPortal` → its picked process ids, in the order they were picked. */
export function groupByPortal(keys: string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>()
  for (const { idPortal, idPs } of parseProcessKeys(keys)) {
    const ids = groups.get(idPortal)
    if (ids) ids.push(idPs)
    else groups.set(idPortal, [idPs])
  }
  return groups
}

/** Reads the selection of a saved generation, including the ones saved when each field held one id. */
export function selectionFromParams(params: {
  idPortals?: string[]
  processos?: string[]
  idPortal?: string
  idPs?: string
}): { idPortals: string[]; processos: string[] } {
  if (params.idPortals) return { idPortals: params.idPortals, processos: params.processos ?? [] }
  const idPortal = params.idPortal?.trim() ?? ""
  const idPs = params.idPs?.trim() ?? ""
  return {
    idPortals: idPortal ? [idPortal] : [],
    processos: idPortal && idPs ? [processKey(idPortal, idPs)] : [],
  }
}

/** The picked processes as run targets, named from the loaded lists (a process restored from the
 *  history, or no longer active, keeps only its id). */
export function pickedProcessRefs(
  keys: string[],
  byPortal: Record<string, PortalProcessList["processes"]>,
  portalTitle: (idPortal: string) => string
): PortalProcessRef[] {
  return parseProcessKeys(keys).map(({ idPortal, idPs }) => {
    const found = byPortal[idPortal]?.find((p) => p.id === idPs)
    return {
      id: idPs,
      identifier: found?.identifier ?? idPs,
      name: found?.name ?? `Processo ${idPs}`,
      portal: { id: idPortal, title: portalTitle(idPortal) },
    }
  })
}

/** Identifies one process of a run — the same process id may be listed by two portals. */
export const processRefKey = (ref: PortalProcessRef) => (ref.portal ? processKey(ref.portal.id, ref.id) : ref.id)
