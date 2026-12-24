/** Shapes of lib/mobile-rpc/modules/soap.ts. */
export type Method = { id: string; method: string; label: string }
export type EndpointType = { id: string; type: string; label: string; suffix: string; methods: Method[] }

export type Context = { coligate: string; branch: string; levelEducation: string; codSystem: string; user: string }
export type Sql = { codColigada: string; codSentenca: string; parameters: string; context: string }

export type Snapshot = {
  typeId: string
  methodId: string
  sistemaId: string
  clientId: string
  tbcId: string
  dataserverId: string
  processId: string
  context: { coligate: number | null; branch: number | null; levelEducation: number | null; codSystem: string; user: string }
  timeout: number
  sql?: Sql
}
export type SavedCall = {
  id: string
  kind: "favorite" | "template"
  name: string
  description: string | null
  xml: string
  snapshot: Snapshot | null
}

export type SoapScreenData = {
  confirmWrites: boolean
  types: EndpointType[]
  tbcs: { id: string; name: string; user: string; client: { id: string; name: string } | null }[]
  clients: { id: string; name: string }[]
  sistemas: { id: string; code: string; internalName: string }[]
  dataservers: { id: string; code: string; name: string }[]
  processes: { id: string; code: string; name: string }[]
  favorites: SavedCall[]
  templates: SavedCall[]
}

export type InputKind =
  | "flag"
  | "boolean"
  | "integer"
  | "decimal"
  | "datetime"
  | "date"
  | "time"
  | "binary"
  | "text"
  | "longText"

export type SchemaTable = { name: string; fields: Record<string, unknown>[] }

export type RecordField = {
  table: string
  name: string
  label: string
  input: InputKind
  isPrimaryKey?: boolean
  required?: boolean
  readOnly?: boolean
}
export type RecordGroup = { key: string; title: string; blocks: { title?: string; fields: RecordField[] }[] }
export type LeafGroup = { key: string; name: string; fields: { path: number[]; label: string; value: string; input: InputKind }[] }

export type Schema =
  | { kind: "process"; processXml: string; leafGroups: LeafGroup[] }
  | { kind: "pk"; mainTable: string; pk: { name: string; caption: string }[]; tableNames: string[]; tables: SchemaTable[] }
  | { kind: "record"; tables: SchemaTable[]; rootName: string; groups: RecordGroup[] }

export type ResultTable = { name: string; columns: string[]; rows: Record<string, string>[]; total: number }
export type SchemaResult = {
  name: string
  fields: { name: string; caption?: string; type?: string; defaultValue?: string; maxLength?: string; isPrimaryKey?: boolean }[]
}
export type Response = {
  duration: number
  status: number
  warning: string | null
  xml: string
  json: string
  truncated: boolean
  schema: SchemaResult[] | null
  showPrimaryKey: boolean
  tables: ResultTable[] | null
}
