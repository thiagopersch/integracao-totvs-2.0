import { describe, expect, it } from "vitest"
import { buildPermissionTree, toProfileLinks } from "./permission-tree"

const row = (over: Record<string, string>) => ({
  CODCOLIGADA: "1",
  CODSISTEMA: "S",
  SUPERVISOR: "0",
  CODPERFIL: "RUBEUS",
  NOMEPERFIL: "Rubeus",
  TAGMENU: "M1",
  PERMISSIONID: "1",
  FUNCIONALIDADE: "Incluir",
  GRUPO: "Alunos",
  HABILITADO: "1",
  ...over,
})

describe("toProfileLinks", () => {
  it("keeps one entry per coligada, system and profile", () => {
    const links = toProfileLinks([
      row({}),
      row({ TAGMENU: "M2" }),
      row({ CODSISTEMA: "F", SUPERVISOR: "T", CODPERFIL: "" }),
    ])
    expect(links).toHaveLength(2)
    expect(links[1]).toMatchObject({ codSistema: "F", supervisor: true, codPerfil: null })
  })
})

describe("buildPermissionTree", () => {
  it("groups functionalities and counts the enabled ones", () => {
    const [system] = buildPermissionTree([
      row({}),
      row({}),
      row({ PERMISSIONID: "2", FUNCIONALIDADE: "Excluir", HABILITADO: "0" }),
    ])
    const [profile] = system.profiles
    expect(profile).toMatchObject({ total: 2, enabled: 1 })
    expect(profile.groups).toHaveLength(1)
    expect(profile.groups[0].items.map((i) => [i.name, i.enabled])).toEqual([
      ["Excluir", false],
      ["Incluir", true],
    ])
  })

  it("keeps the profile when the query brings no functionality", () => {
    const [system] = buildPermissionTree([row({ TAGMENU: "", FUNCIONALIDADE: "", PERMISSIONID: "" })])
    expect(system.profiles[0]).toMatchObject({ total: 0, groups: [] })
  })
})
