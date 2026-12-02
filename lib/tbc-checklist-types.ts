/** Shapes of the checklist's records — shared by the server actions, the reader service, the share
 *  link handlers and the client (type-only, so safe to import anywhere). */

export type ChecklistFieldRow = {
  table: string
  name: string
  caption: string
  isPrimaryKey: boolean
  /** XSD type from GetSchema without prefix — "short", "int", "string", "dateTime", "base64Binary"… */
  type: string
  configurado: boolean
  valor: string
}

/** One matched row for a table — a table can have more than one when the filtro is scoped to a
 *  broader key (e.g. coligada+IDPS) that several rows share (N áreas ofertadas for 1 processo). */
export type ChecklistRecord = {
  key: string
  label: string
  fields: ChecklistFieldRow[]
}

export type ChecklistTableResult = {
  table: string
  records: ChecklistRecord[]
  /** TOTVS returned no row for this table — `records` then holds one blank record (every field
   *  "Não configurado") so the checklist still shows what would need configuring. */
  empty: boolean
}

/** Name/caption/PK flag of one schema field — what the client keeps to render a table's tab. */
export type ChecklistFieldMeta = {
  name: string
  caption: string
  isPrimaryKey: boolean
  type: string
}

export type ChecklistTableMeta = {
  name: string
  fields: ChecklistFieldMeta[]
}

/** One row of a Data Server's main table, addressable by `ReadRecord` (`primaryKey` = its PK
 *  values in schema order joined by ";", e.g. "1;1052") to load its related (child) tables. */
export type ChecklistParent = {
  key: string
  label: string
  primaryKey: string
  /** Set when this row's ReadRecord failed — its main-table fields then come from the (partial)
   *  ReadView row instead. */
  error?: string
}

/** Related tables' records under one parent row (e.g. SPSFormaInscricaoPS of the processo, or the
 *  documentos exigidos of one área ofertada), keyed by table name. */
export type ChecklistRelatedGroup = {
  parentKey: string
  results: Record<string, ChecklistTableResult>
}

/** coligada/filial/tipo de curso — same 3 fields the SOAP Builder always sends as Contexto. */
export type ChecklistContext = {
  coligate: number
  branch: number
  levelEducation: number
}
