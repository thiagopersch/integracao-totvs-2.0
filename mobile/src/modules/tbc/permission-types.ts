/** Shapes of lib/mobile-rpc/modules/permissions.ts. */
export type Access = { code: string; label: string }
export type ReferenceProfile = {
  key: string
  label: string
  codSistema: string
  source?: string
  suggestedCodPerfil: string
  accesses: Access[]
}
export type Probe = { code: string; label: string; group: string }
export type Model = { key: string; label: string; profiles: ReferenceProfile[]; dataservers: Probe[] }

export type PermissionScreen = {
  tbc: { id: string; name: string; user: string }
  models: Model[]
  systemNames: Record<string, string>
  sentence: { codColigada: number; codSistema: string; title: string }
}

export type ProfileLink = {
  codColigada: string
  codSistema: string
  supervisor: boolean
  codPerfil: string | null
  nomePerfil: string | null
}
export type SystemTree = {
  codSistema: string
  supervisor: boolean
  profiles: {
    codColigada: string
    codPerfil: string | null
    nomePerfil: string | null
    total: number
    enabled: number
    groups: { name: string; items: { key: string; tagmenu: string; name: string; enabled: boolean }[] }[]
  }[]
}
export type RunResult = { links: ProfileLink[]; tree: SystemTree[]; rows: number }

export type DiffStatus = "ok" | "missing" | "extra"
export type Diff = {
  rows: { code: string; label: string; status: DiffStatus }[]
  ok: number
  missing: number
  extra: number
  coverage: number
}
export type UploadedProfile = { codPerfil: string; nomePerfil: string; codSistema: string | null; fileName: string }
export type Reports = {
  profiles: UploadedProfile[]
  assignment: Record<string, number | undefined>
  diffs: Record<string, Diff[]>
}

export type RmSentence = { code: string; title: string; content: string; normalized: string; parameters: string[] }
