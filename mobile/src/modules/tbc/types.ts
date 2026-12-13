/** Shapes of lib/mobile-rpc/modules/checklist.ts. */
export type Link = { parentCode: string; fields: { parent: string; child: string }[] }

export type ChecklistDataserver = {
  id: string
  dataserverCode: string
  fields: { table: string; name: string }[]
  links: Link[]
}

export type Processo = {
  id: string
  codColigada: number
  codFilial: number
  levelEducation: number
  idps: number
  name: string
}

export type Checklist = {
  id: string
  tbcId: string
  name: string
  coligateContext: number | null
  branchContext: number | null
  levelEducationContext: number | null
  listingDataserverCode: string | null
  listingIdFields: string[]
  listingLabelField: string | null
  dataservers: ChecklistDataserver[]
  processos: Processo[]
  orderProblems: { child: string; parent: string }[]
}

export type ScreenData = {
  tbc: { id: string; name: string; user: string; client: string | null }
  dataservers: { code: string; name: string }[]
  checklists: Checklist[]
}

export type ContextForm = { coligate: string; branch: string; levelEducation: string }
export type Context = { coligate: number; branch: number; levelEducation: number }

export function toContext(form: ContextForm): Context | null {
  const values = [form.coligate, form.branch, form.levelEducation]
  if (values.some((v) => !/^\d+$/.test(v.trim()))) return null
  return { coligate: Number(values[0]), branch: Number(values[1]), levelEducation: Number(values[2]) }
}

export const contextForm = (checklist?: Checklist | null): ContextForm => ({
  coligate: String(checklist?.coligateContext ?? ""),
  branch: String(checklist?.branchContext ?? ""),
  levelEducation: String(checklist?.levelEducationContext ?? ""),
})

export type RenderedField = {
  name: string
  caption: string
  ok: boolean
  on: boolean
  value: string
  file?: { binary: boolean; content: string }
}
export type RenderedRecord = { key: string; label: string; fields: RenderedField[] }
export type RenderedResult = { table: string; empty: boolean; labelled: boolean; records: RenderedRecord[] }

export type Section = { table: string; title?: string; fields?: string[]; view?: "fieldMatrix" }
export type Tab = { name: string; sections: Section[] }

export type Parent = { key: string; label: string; primaryKey: string; error?: string }

export type Loaded = {
  code: string
  context: Context
  mainTable: string
  matchValues: Record<string, string>
  tables: { name: string; fields: unknown[] }[]
  parents: Parent[]
  truncated: boolean
  mainResult: unknown
  main: RenderedResult
  view: { layout: boolean; tabs: Tab[] }
  linkedBy: { parentName: string; fields: { parent: string; child: string }[]; parentTruncated: boolean }[]
}

export type RelatedState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "loaded"; result: RenderedResult }

export type LoadState =
  | { status: "waiting" }
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "loaded"; data: Loaded; related: Record<string, Record<string, RelatedState>> }

export type SchemaField = { name: string; caption: string; isPrimaryKey: boolean; type: string }
export type PickerTab = { name: string; sections: { key: string; title: string; table: string; fields: SchemaField[] }[] }
