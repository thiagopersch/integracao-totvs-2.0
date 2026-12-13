import type { Href } from "expo-router"
/**
 * A registry screen described as data: the list (rpc "<x>.list", search, sort, filters with the
 * selects first, row look) and the form (fields, same names the web form posts). Rendered by
 * src/app/crud/[entity]/index.tsx and form.tsx, so every simple cadastro behaves the same way:
 * sorting on every list, deactivate and delete go through the server's blocking-reference checks.
 */
import type { PickerOption } from "@/components/picker"
import type { IconName } from "@/components/ui"

export type Item = Record<string, unknown> & { id: string }

/** Options of a select: fixed, or loaded from an rpc that returns `{ id, name, color? }[]`. */
export type OptionSource =
  | PickerOption[]
  // `search`: the list is too big to load at once; the typed text goes as the rpc's argument.
  | { rpc: string; args?: unknown[]; map?: (row: Item) => PickerOption; search?: boolean }

export type FieldDef = {
  key: string
  label: string
  type:
    | "text"
    | "textarea"
    | "email"
    | "phone"
    | "document"
    | "url"
    | "image"
    | "number"
    | "money"
    | "code"
    | "color"
    | "switch"
    | "select"
    | "multiselect"
    | "date"
    | "time"
    | "password"
  /** Field shown only when this holds (e.g. the run time of a scheduled backup). */
  visible?: (values: Record<string, unknown>) => boolean
  /** Other fields to set when this one changes (e.g. the only TBC of the chosen client). */
  onChangeSet?: (value: unknown, values: Record<string, unknown>) => Record<string, unknown>
  required?: boolean
  placeholder?: string
  hint?: string
  description?: string
  options?: OptionSource
  /** Only shown when editing / creating. */
  only?: "create" | "edit"
  /** Initial value on a new record. */
  defaultValue?: unknown
  /** Cascade: keeps only the options (raw rows) that fit the other values (e.g. requesters of the chosen clients). */
  filterOptions?: (row: Item, values: Record<string, unknown>) => boolean
  /** Label after the field name with the count of chosen items ("Clientes (2)"). */
  counted?: boolean
  /** Heading the field sits under (the web dialog's tabs, stacked on the phone). */
  section?: string
  /** image: accepted MIME types and size limit (the web input's accept / hint). */
  accept?: string[]
  maxBytes?: number
  /** Label / hint that follow the other values (e.g. "Horas do escopo" for a closed-scope contract). */
  labelOf?: (values: Record<string, unknown>) => string | undefined
  hintOf?: (values: Record<string, unknown>) => string | undefined
}

export type Can = (resource: string, action?: string) => boolean

export type FilterDef =
  | { key: string; label: string; type: "select"; options: OptionSource; multiple?: boolean }
  | { key: string; label: string; type: "status" }

/** First page of the list response beyond `{ data, meta }` (e.g. the month a contract's usage refers to). */
export type ListMeta = Record<string, unknown>

/** A row menu entry of its own (the web's extraItems that do something besides opening a page). */
export type CrudAction = {
  label: string
  destructive?: boolean
  /** Opens this screen (with the row handed over when `handOff`). */
  href?: Href
  handOff?: boolean
  /** Runs this rpc after `confirm` (when given); the toast shows `success(result)` or the default. */
  rpc?: { name: string; args: unknown[]; timeoutMs?: number }
  confirm?: { title: string; message: string; label: string }
  success?: (result: unknown) => string
}

export type CrudConfig = {
  /** Route segment: /crud/<key>. */
  key: string
  title: string
  /** "tag", "setor" — used in messages ("Excluir tag?"). */
  singular: string
  icon: IconName
  /** RBAC resource of the web page (create/update/delete checked as <resource>:<action>). */
  resource: string
  /** One grant for create, update and delete (e.g. "manage"), when the web has no separate ones. */
  writeAction?: string
  rpc: {
    list: string
    create?: string
    update?: string
    remove?: string
    /** (id, active: boolean) */
    setStatus?: string
    /** (ids) → { deletedCount, blocked: { id, reasons }[] } */
    bulkRemove?: string
  }
  /** Extra buttons of the form that call an rpc with the current values (e.g. "Validar TBC"). */
  formActions?: { label: string; rpc: string; needs: string[]; success: string }[]
  /** Follow-up of a save that runs on its own (e.g. downloading the pages of a new data source). */
  afterSave?: (result: unknown) => { name: string; args: unknown[]; timeoutMs: number; success: string } | null
  /** Screen-level actions above the list (e.g. "Importar sentenças padrões"). */
  listActions?: { label: string; icon: IconName; href: Href; action: string }[]
  /** Args after the list params (e.g. departments.list takes the client filter as 2nd arg). */
  listArgs?: (filters: Record<string, string | undefined>) => unknown[]
  /** The list has the period selector; the period ({ year, month? } | null) goes after listArgs. */
  period?: boolean
  /** Line under the counter (e.g. "Consumo de dezembro/2026"). */
  note?: (meta: ListMeta) => string | undefined
  /** Filters copied to a new record's form (e.g. the client the list was opened for). */
  presetFromFilters?: string[]
  /** Filters that are sent inside ListParams.filters (the rest go through listArgs). */
  paramFilters?: string[]
  sorts: { id: string; name: string }[]
  filters?: FilterDef[]
  fields: FieldDef[]
  /** Record → form values (defaults to the field keys of the record). */
  toValues?: (item: Item) => Record<string, unknown>
  /** Form values → the body the action reads (defaults to the values). */
  toBody?: (values: Record<string, unknown>, editing: boolean) => Record<string, unknown>
  row: {
    title: (item: Item) => string
    subtitle?: (item: Item) => string | undefined
    color?: (item: Item) => string | undefined
    /** false = shown as inactive (when the entity has a status). */
    active?: (item: Item) => boolean
    badges?: (item: Item) => { label: string; color: string }[]
    /** Extra lines (values the web shows in columns). */
    lines?: (item: Item, meta: ListMeta) => string[]
    /** A progress bar (e.g. contract consumption). */
    progress?: (
      item: Item,
      meta: ListMeta
    ) => { value: number; color: string; label: string; caption?: string; details?: string[] } | null
    /** Tapping the row opens this screen instead of the form (e.g. the client dashboard). */
    open?: (item: Item, can: Can) => Href | null
  }
  /** Extra items of the row menu (the web's extraItems: history, contracts…). */
  links?: (item: Item, can: Can) => { label: string; href: Href }[]
  actions?: (item: Item, can: Can, meta: ListMeta) => CrudAction[]
  emptyIcon?: IconName
}
