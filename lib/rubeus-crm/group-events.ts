import type { CrmEvent, CrmOpportunity, CrmProcess } from "./types"

export interface EventGroup {
  id: string
  nome: string
  events: CrmEvent[]
}

export const NO_REGISTRO_GROUP = "__sem-registro"

/** Case, accents and repeated spaces do not matter when matching process names. */
export const normName = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()

/**
 * Events grouped by process, oldest first inside each one. An event belongs to the process of its
 * registro (`registroId`); failing that, to the process named at the end of its type ("Entrou na
 * etapa X - <Processo>"); otherwise to "Sem registro", which comes last. Group order follows
 * `processes` (the order the opportunities are shown in), then any other process found.
 */
export function groupEventsByProcess(events: CrmEvent[], opportunities: CrmOpportunity[], processes: { id: string; nome: string }[] = []): EventGroup[] {
  const byRegistro = new Map(opportunities.map((o) => [o.id, o]))
  const known = new Map<string, { id: string; nome: string }>()
  const add = (id: string | null, nome: string | null) => {
    if (!nome) return
    const key = normName(nome)
    if (!known.has(key)) known.set(key, { id: id ?? `nome:${key}`, nome })
  }
  for (const p of processes) add(p.id, p.nome)
  for (const o of opportunities) add(o.processoId, o.processo)

  const names = [...known.entries()].sort((a, b) => b[0].length - a[0].length)
  const groups = new Map<string, EventGroup>()
  const push = (id: string, nome: string, e: CrmEvent) => {
    const g = groups.get(id) ?? { id, nome, events: [] }
    g.events.push(e)
    groups.set(id, g)
  }

  for (const e of events) {
    const reg = e.registroId ? byRegistro.get(e.registroId) : undefined
    if (reg?.processo || reg?.processoId) {
      const hit = known.get(normName(reg.processo)) ?? [...known.values()].find((k) => k.id === reg.processoId)
      push(hit?.id ?? reg.processoId ?? `nome:${normName(reg.processo)}`, hit?.nome ?? reg.processo ?? "Sem processo", e)
      continue
    }
    const tipo = normName(e.tipo)
    const bySuffix = names.find(([key]) => tipo.endsWith(` - ${key}`) || tipo.endsWith(`- ${key}`))
    if (bySuffix) push(bySuffix[1].id, bySuffix[1].nome, e)
    else push(NO_REGISTRO_GROUP, "Sem registro", e)
  }

  const order = [...known.values()].map((k) => k.id)
  return [...groups.values()].sort((a, b) => {
    if (a.id === NO_REGISTRO_GROUP) return 1
    if (b.id === NO_REGISTRO_GROUP) return -1
    return (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999)
  })
}

/** Events of one process split by where they came from (`origem`): biggest first, "Sem origem" last. */
export function groupEventsByOrigin(events: CrmEvent[]): EventGroup[] {
  const groups = new Map<string, EventGroup>()
  for (const e of events) {
    const nome = e.origem?.trim() || "Sem origem"
    const id = e.origem?.trim() ? `origem:${normName(nome)}` : "origem:__sem"
    const g = groups.get(id) ?? { id, nome, events: [] }
    g.events.push(e)
    groups.set(id, g)
  }
  return [...groups.values()].sort((a, b) => {
    if (a.id === "origem:__sem") return 1
    if (b.id === "origem:__sem") return -1
    return b.events.length - a.events.length || a.nome.localeCompare(b.nome, "pt-BR")
  })
}

export type { CrmProcess }
