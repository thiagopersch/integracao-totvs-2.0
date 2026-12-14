/**
 * Base de conhecimento: dataserver-table, process-table, sistema-table, data-source(-category)-table,
 * totvs-dictionary-table and totvs-table-links-table of the web.
 */
import type { Href } from "expo-router"

import type { CrudConfig, FieldDef, Item } from "./types"

const text = (value: unknown) => (typeof value === "string" ? value : "")
const statusOf = (item: Item) => item.status !== false

const sortsOf = (columns: [field: string, label: string][]) =>
  columns.flatMap(([field, label]) => [
    { id: `${field}:asc`, name: `${label} (crescente)` },
    { id: `${field}:desc`, name: `${label} (decrescente)` },
  ])

const codeNameSorts = sortsOf([
  ["code", "Código"],
  ["name", "Nome"],
  ["nameAlternative", "Nome alternativo"],
])

const rpcOf = (prefix: string) => ({
  list: `${prefix}.list`,
  create: `${prefix}.create`,
  update: `${prefix}.update`,
  remove: `${prefix}.delete`,
  bulkRemove: `${prefix}.bulkDelete`,
})

const codeNameRow: CrudConfig["row"] = {
  title: (item) => text(item.name),
  subtitle: (item) => text(item.code),
  lines: (item) => (text(item.nameAlternative) ? [text(item.nameAlternative)] : []),
}

const nameFields = (namePlaceholder: string): FieldDef[] => [
  { key: "name", label: "Nome", type: "text", required: true, placeholder: namePlaceholder },
  { key: "nameAlternative", label: "Nome Alternativo", type: "text", placeholder: "Nome alternativo (opcional)" },
]

export const dataservers: CrudConfig = {
  key: "dataservers",
  title: "Dataservers",
  singular: "dataserver",
  icon: "server-outline",
  resource: "dataservers",
  rpc: rpcOf("dataservers"),
  sorts: codeNameSorts,
  fields: [
    {
      key: "validationTbcId",
      label: "TBC para validação",
      type: "select",
      required: true,
      options: { rpc: "dataservers.tbcOptions" },
      hint: "O dataserver só é salvo depois de confirmado neste TBC.",
    },
    {
      key: "code",
      label: "Código",
      type: "text",
      required: true,
      placeholder: "Código único (DataServerName no TOTVS)",
    },
    ...nameFields("Nome do dataserver"),
  ],
  formActions: [
    {
      label: "Validar dataserver",
      rpc: "dataservers.validate",
      needs: ["validationTbcId", "code"],
      success: "Dataserver válido — pode salvar",
    },
  ],
  row: codeNameRow,
}

export const processes: CrudConfig = {
  key: "processes",
  title: "Processos",
  singular: "processo",
  icon: "git-branch-outline",
  resource: "processes",
  rpc: rpcOf("processes"),
  sorts: codeNameSorts,
  fields: [
    { key: "code", label: "Código", type: "text", required: true, placeholder: "Código único" },
    ...nameFields("Nome do processo"),
  ],
  row: codeNameRow,
}

export const systems: CrudConfig = {
  key: "systems",
  title: "Sistemas TOTVS",
  singular: "sistema",
  icon: "apps-outline",
  resource: "sistemas",
  rpc: rpcOf("sistemas"),
  sorts: sortsOf([
    ["code", "Código"],
    ["internalName", "Nome interno"],
    ["externalName", "Nome externo"],
  ]),
  fields: [
    { key: "code", label: "Código", type: "text", required: true, placeholder: "Ex: T" },
    { key: "internalName", label: "Nome Interno TOTVS", type: "text", required: true, placeholder: "Ex: RM Nucleus" },
    {
      key: "externalName",
      label: "Nome Externo TOTVS",
      type: "text",
      required: true,
      placeholder: "Ex: Estoque, Compras e Faturamento",
    },
  ],
  row: {
    title: (item) => text(item.externalName),
    subtitle: (item) => `${text(item.code)} · ${text(item.internalName)}`,
  },
}

const SYNC: Record<string, { label: string; color: string }> = {
  OK: { label: "Sincronizada", color: "#22c55e" },
  WEB: { label: "Consulta pela web", color: "#22c55e" },
  ERROR: { label: "Erro", color: "#ef4444" },
  PENDING: { label: "Pendente", color: "#6b7280" },
}

const syncCall = (id: string) => ({ name: "dataSources.sync", args: [id], timeoutMs: 320_000 })

export const dataSources: CrudConfig = {
  key: "data-sources",
  title: "Fontes de dados",
  singular: "fonte de dados",
  icon: "link-outline",
  resource: "data_sources",
  rpc: { ...rpcOf("dataSources"), setStatus: "dataSources.setStatus" },
  paramFilters: ["categoryId", "status", "syncStatus"],
  sorts: sortsOf([
    ["title", "Título"],
    ["categoryName", "Categoria"],
    ["link", "Link"],
    ["syncStatus", "Sincronização"],
    ["status", "Status"],
  ]),
  filters: [
    { key: "categoryId", label: "Categoria", type: "select", options: { rpc: "dataSources.categoryOptions" } },
    {
      key: "syncStatus",
      label: "Sincronização",
      type: "select",
      options: Object.entries(SYNC).map(([id, s]) => ({ id, name: s.label })),
    },
    { key: "status", label: "Status", type: "status" },
  ],
  fields: [
    { key: "status", label: "Disponível para o assistente de IA", type: "switch", defaultValue: true },
    {
      key: "categoryId",
      label: "Categoria",
      type: "select",
      required: true,
      options: { rpc: "dataSources.categoryOptions" },
    },
    { key: "title", label: "Título", type: "text", required: true, placeholder: "Ex.: Framework TOTVS - Consulta SQL" },
    // Documents (written on the web) have a generated address here: the server keeps it as is.
    { key: "link", label: "Link", type: "url", required: true, placeholder: "https://tdn.totvs.com/..." },
    {
      key: "includeChildren",
      label: "Incluir páginas filhas",
      type: "switch",
      defaultValue: true,
      description: "Mesmo domínio e caminho, até 20 páginas",
    },
  ],
  // A new or changed link leaves the snapshot stale (PENDING): download it right away, like the web.
  afterSave: (result) => {
    const saved = (result as { data?: { id: string; origin: string; syncStatus: string } } | null)?.data
    return saved?.origin === "LINK" && saved.syncStatus === "PENDING"
      ? { ...syncCall(saved.id), success: "Documentação sincronizada" }
      : null
  },
  actions: (item, can) => [
    ...(text(item.link).startsWith("http") ? [{ label: "Abrir link", href: text(item.link) as Href }] : []),
    ...(item.origin === "LINK" && can("data_sources", "update")
      ? [{ label: "Sincronizar", rpc: syncCall(item.id), success: () => "Documentação sincronizada" }]
      : []),
  ],
  row: {
    title: (item) => text(item.title),
    subtitle: (item) => text((item.category as { name?: string } | null)?.name),
    active: statusOf,
    lines: (item) => [item.origin === "DOCUMENT" ? "Documento escrito na web" : text(item.link), text(item.syncError)].filter(Boolean),
    badges: (item) => [
      (item.origin === "MANUAL" || item.origin === "DOCUMENT") && item.syncStatus === "OK"
        ? { label: item.origin === "DOCUMENT" ? "Documento" : "Conteúdo manual", color: "#22c55e" }
        : (SYNC[text(item.syncStatus)] ?? SYNC.PENDING),
    ],
  },
}

export const dataSourceCategories: CrudConfig = {
  key: "data-source-categories",
  title: "Categorias de fontes",
  singular: "categoria",
  icon: "folder-outline",
  resource: "data_source_categories",
  rpc: { ...rpcOf("dataSourceCategories"), setStatus: "dataSourceCategories.setStatus" },
  paramFilters: ["status"],
  sorts: sortsOf([
    ["name", "Nome"],
    ["description", "Descrição"],
    ["status", "Status"],
  ]),
  filters: [{ key: "status", label: "Status", type: "status" }],
  fields: [
    { key: "status", label: "Categoria ativa", type: "switch", defaultValue: true },
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Ex.: TDN, Manual RM, API Rubeus" },
    { key: "description", label: "Descrição", type: "textarea", placeholder: "Opcional" },
  ],
  row: {
    title: (item) => text(item.name),
    subtitle: (item) => text(item.description),
    active: statusOf,
    lines: (item) => [`${(item._count as { dataSources?: number } | undefined)?.dataSources ?? 0} fonte(s)`],
  },
}

export const dictionary: CrudConfig = {
  key: "dictionary",
  title: "Dicionário de dados",
  singular: "registro do dicionário",
  icon: "book-outline",
  resource: "totvs_dictionary",
  rpc: rpcOf("dictionary"),
  paramFilters: ["table", "tablesOnly"],
  listActions: [
    { label: "Importar / exportar", icon: "swap-vertical-outline", href: "/totvs/rm-files?kind=dictionary", action: "read" },
  ],
  sorts: sortsOf([
    ["table", "Tabela"],
    ["column", "Coluna"],
    ["description", "Descrição"],
  ]),
  filters: [
    { key: "table", label: "Tabela", type: "select", options: { rpc: "dictionary.tables", search: true } },
    { key: "tablesOnly", label: "Somente tabelas", type: "select", options: [{ id: "true", name: "Sim" }] },
  ],
  fields: [
    { key: "table", label: "Tabela", type: "text", required: true, placeholder: "Ex: PPESSOA" },
    {
      key: "column",
      label: "Coluna",
      type: "text",
      required: true,
      placeholder: "Ex: CODCOLIGADA",
      hint: "Use # para a descrição da própria tabela.",
    },
    { key: "description", label: "Descrição", type: "textarea", placeholder: "Ex: Código Identificador da Coligada" },
  ],
  row: {
    title: (item) => (item.column === "#" ? text(item.table) : `${text(item.table)}.${text(item.column)}`),
    subtitle: (item) => text(item.description),
    badges: (item) => (item.column === "#" ? [{ label: "Tabela", color: "#3b82f6" }] : []),
  },
}

const fieldsHint = "Vários campos separados por vírgula, pareados pela posição."

export const tableLinks: CrudConfig = {
  key: "table-links",
  title: "Relacionamentos de tabelas",
  singular: "relacionamento",
  icon: "git-network-outline",
  resource: "totvs_table_links",
  rpc: rpcOf("tableLinks"),
  paramFilters: ["masterTable", "childTable"],
  listActions: [
    { label: "Importar / exportar", icon: "swap-vertical-outline", href: "/totvs/rm-files?kind=table-links", action: "read" },
  ],
  sorts: sortsOf([
    ["masterTable", "Tabela mestre"],
    ["childTable", "Tabela filha"],
    ["masterField", "Campo mestre"],
    ["childField", "Campo filho"],
  ]),
  filters: [
    { key: "masterTable", label: "Tabela mestre", type: "select", options: { rpc: "tableLinks.tables", search: true } },
    { key: "childTable", label: "Tabela filha", type: "select", options: { rpc: "tableLinks.tables", search: true } },
  ],
  fields: [
    { key: "masterTable", label: "Tabela mestre", type: "text", required: true },
    { key: "childTable", label: "Tabela filha", type: "text", required: true },
    {
      key: "masterField",
      label: "Campo mestre",
      type: "text",
      required: true,
      placeholder: "Ex: CODCOLIGADA,CHAPA",
      hint: fieldsHint,
    },
    {
      key: "childField",
      label: "Campo filho",
      type: "text",
      required: true,
      placeholder: "Ex: CODCOLIGADA,CHAPA",
      hint: fieldsHint,
    },
  ],
  row: {
    title: (item) => `${text(item.masterTable)} → ${text(item.childTable)}`,
    subtitle: (item) => `${text(item.masterField)} → ${text(item.childField)}`,
  },
}
