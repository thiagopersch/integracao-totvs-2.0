/**
 * Turns the rows of the permissions query into what the screen shows: the profiles per system and
 * the tree system → profile → group → functionality. Pure — runs on the server, so the (large) rows
 * of the query don't travel to the browser.
 */

export type TbcUserProfileLink = {
  codColigada: string
  codSistema: string
  supervisor: boolean
  codPerfil: string | null
  nomePerfil: string | null
}

export type PermissionItem = { key: string; tagmenu: string; permissionId: string; name: string; enabled: boolean }
export type PermissionGroup = { name: string; enabled: number; items: PermissionItem[] }
export type PermissionProfile = {
  codColigada: string
  codPerfil: string | null
  nomePerfil: string | null
  total: number
  enabled: number
  groups: PermissionGroup[]
}
export type PermissionSystem = { codSistema: string; supervisor: boolean; profiles: PermissionProfile[] }

type Row = Record<string, string | undefined>

const truthy = (value: string | undefined) => ["1", "T", "S", "TRUE"].includes((value ?? "").trim().toUpperCase())

const profileKey = (r: Row) => `${r.CODCOLIGADA ?? ""}|${r.CODSISTEMA ?? ""}|${r.CODPERFIL ?? ""}`

/** One entry per coligada × system × profile (the query repeats it for every functionality). */
export function toProfileLinks(rows: Row[]): TbcUserProfileLink[] {
  const links = new Map<string, TbcUserProfileLink>()
  for (const r of rows) {
    const key = profileKey(r)
    if (links.has(key)) continue
    links.set(key, {
      codColigada: r.CODCOLIGADA ?? "",
      codSistema: r.CODSISTEMA ?? "",
      supervisor: truthy(r.SUPERVISOR),
      codPerfil: r.CODPERFIL || null,
      nomePerfil: r.NOMEPERFIL || null,
    })
  }
  return [...links.values()]
}

const byName = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true })

export function buildPermissionTree(rows: Row[]): PermissionSystem[] {
  // profile key → group name → item key → item
  const functionalities = new Map<string, Map<string, Map<string, PermissionItem>>>()
  for (const r of rows) {
    if (!r.TAGMENU && !r.FUNCIONALIDADE) continue
    const profile = profileKey(r)
    const group = r.GRUPO?.trim() || "Sem grupo"
    const key = `${r.TAGMENU ?? ""}_${r.PERMISSIONID ?? ""}_${r.FUNCIONALIDADE ?? ""}`
    let groups = functionalities.get(profile)
    if (!groups) functionalities.set(profile, (groups = new Map()))
    let items = groups.get(group)
    if (!items) groups.set(group, (items = new Map()))
    const current = items.get(key)
    if (current) current.enabled ||= truthy(r.HABILITADO)
    else {
      items.set(key, {
        key,
        tagmenu: r.TAGMENU ?? "",
        permissionId: r.PERMISSIONID ?? "",
        name: r.FUNCIONALIDADE?.trim() || r.TAGMENU || "",
        enabled: truthy(r.HABILITADO),
      })
    }
  }

  const systems = new Map<string, PermissionSystem>()
  for (const link of toProfileLinks(rows)) {
    let system = systems.get(link.codSistema)
    if (!system)
      systems.set(link.codSistema, (system = { codSistema: link.codSistema, supervisor: false, profiles: [] }))
    system.supervisor ||= link.supervisor
    const key = `${link.codColigada}|${link.codSistema}|${link.codPerfil ?? ""}`
    const groups = [...(functionalities.get(key) ?? new Map<string, Map<string, PermissionItem>>())]
      .map(([name, map]) => {
        const items = [...map.values()].sort((a, b) => byName(a.name, b.name))
        return { name, enabled: items.filter((i) => i.enabled).length, items }
      })
      .sort((a, b) => byName(a.name, b.name))
    system.profiles.push({
      codColigada: link.codColigada,
      codPerfil: link.codPerfil,
      nomePerfil: link.nomePerfil,
      total: groups.reduce((n, g) => n + g.items.length, 0),
      enabled: groups.reduce((n, g) => n + g.enabled, 0),
      groups,
    })
  }
  return [...systems.values()].sort((a, b) => byName(a.codSistema, b.codSistema))
}
