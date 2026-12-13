/** TOTVS RM registries: tbc-table, sentence-table, sentence-category-table and filter-table of the web. */
import { formatDateTime } from "@/lib/format"

import type { CrudConfig, FieldDef, Item, OptionSource } from "./types"

const text = (value: unknown) => (typeof value === "string" ? value : "")
const statusOf = (item: Item) => item.status !== false
const nameOf = (value: unknown) => text((value as { name?: unknown } | null)?.name)
const colorIn = (value: unknown) => text((value as { color?: unknown } | null)?.color) || undefined

const sortsOf = (columns: [field: string, label: string][]) =>
  columns.flatMap(([field, label]) => [
    { id: `${field}:asc`, name: `${label} (crescente)` },
    { id: `${field}:desc`, name: `${label} (decrescente)` },
  ])

const YES_NO = [
  { id: "true", name: "Sim" },
  { id: "false", name: "Não" },
]

const activeField = (label: string): FieldDef => ({ key: "status", label, type: "switch", defaultValue: true })

export const tbcs: CrudConfig = {
  key: "tbcs",
  title: "TBCs",
  singular: "TBC",
  icon: "server-outline",
  resource: "tbcs",
  rpc: {
    list: "tbcs.list",
    create: "tbcs.create",
    update: "tbcs.update",
    remove: "tbcs.delete",
    setStatus: "tbcs.setStatus",
    bulkRemove: "tbcs.bulkDelete",
  },
  paramFilters: ["clientId", "status", "notRequiredLicense"],
  sorts: sortsOf([
    ["name", "Nome"],
    ["link", "Link"],
    ["notRequiredLicense", "Não consumir licença"],
    ["status", "Status"],
  ]),
  filters: [
    { key: "clientId", label: "Clientes", type: "select", options: { rpc: "tbcs.filterClients" } },
    { key: "status", label: "Ativo", type: "select", options: YES_NO },
    { key: "notRequiredLicense", label: "Utiliza métodos sem licenças", type: "select", options: YES_NO },
  ],
  fields: [
    activeField("Ativado"),
    { key: "notRequiredLicense", label: "Não consumir licença", type: "switch" },
    { key: "clientId", label: "Cliente", type: "select", required: true, options: { rpc: "tbcs.clientOptions" } },
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome do TBC" },
    { key: "link", label: "Link", type: "url", required: true, placeholder: "https://tbc.exemplo.com" },
    { key: "user", label: "Usuário", type: "text", required: true, placeholder: "Usuário de acesso" },
    { key: "password", label: "Senha", type: "password", required: true, only: "create", placeholder: "Senha de acesso" },
    {
      key: "password",
      label: "Nova senha",
      type: "password",
      only: "edit",
      placeholder: "Digite a nova senha",
      hint: "Deixe em branco para manter. Obrigatória ao alterar o link.",
    },
  ],
  // The stored password never comes to the app.
  toValues: (item) => ({ ...item, password: "" }),
  formActions: [
    { label: "Validar TBC", rpc: "tbcs.test", needs: ["link", "user", "password"], success: "Conexão validada com sucesso" },
  ],
  row: {
    title: (item) => text(item.name),
    subtitle: (item) => text(item.link),
    color: (item) => colorIn(item.client),
    active: statusOf,
    lines: (item) => [
      nameOf(item.client),
      ...(item.warning ? [`⚠︎ ${text((item.warning as { message?: unknown }).message)}`] : []),
    ].filter(Boolean),
    badges: (item) => [
      ...(item.notRequiredLicense ? [{ label: "Não consome licença", color: "#22c55e" }] : []),
      ...(item.warning ? [{ label: text((item.warning as { label?: unknown }).label), color: "#eab308" }] : []),
    ],
  },
  actions: (item, can) => [
    {
      label: "Validar TBC",
      rpc: { name: "tbcs.testById", args: [item.id] },
      success: () => `Conexão com "${text(item.name)}" validada com sucesso`,
    },
    ...(can("tbc_checklist", "read")
      ? [{ label: "Checklist", href: { pathname: "/totvs/tbcs/[id]/checklist" as const, params: { id: item.id } } }]
      : []),
    ...(can("tbc_permissions", "read")
      ? [
          {
            label: "Validar permissões",
            href: { pathname: "/totvs/tbcs/[id]/permissions" as const, params: { id: item.id } },
          },
        ]
      : []),
  ],
}

export const sentences: CrudConfig = {
  key: "sentences",
  title: "Sentenças padrões",
  singular: "sentença",
  icon: "document-text-outline",
  resource: "sentences",
  rpc: {
    list: "sentences.list",
    create: "sentences.create",
    update: "sentences.update",
    remove: "sentences.delete",
    setStatus: "sentences.setStatus",
    bulkRemove: "sentences.bulkDelete",
  },
  paramFilters: ["sentenceCategoryId"],
  sorts: sortsOf([
    ["name", "Nome"],
    ["code", "Código"],
    ["codSystem", "Cód. Sistema"],
    ["status", "Status"],
  ]),
  filters: [
    { key: "sentenceCategoryId", label: "Categoria", type: "select", options: { rpc: "sentences.categoryOptions" } },
  ],
  fields: [
    activeField("Sentença ativa"),
    {
      key: "sentenceCategoryId",
      label: "Categoria",
      type: "select",
      required: true,
      options: { rpc: "sentences.categoryOptions" },
    },
    { key: "code", label: "Código", type: "text", required: true },
    { key: "name", label: "Nome", type: "text", required: true },
    { key: "codSystem", label: "Cód. Sistema", type: "text" },
    { key: "codColigada", label: "Cód. Coligada", type: "text" },
    { key: "content", label: "Sentença SQL", type: "code" },
  ],
  toValues: (item) => ({
    ...item,
    codSystem: text(item.codSystem),
    codColigada: text(item.codColigada),
    content: text(item.content),
  }),
  row: {
    title: (item) => text(item.name),
    subtitle: (item) => [text(item.code), nameOf(item.category)].filter(Boolean).join(" · "),
    active: statusOf,
    lines: (item) => (item.codSystem ? [`Sistema ${text(item.codSystem)}`] : []),
  },
}

export const sentenceCategories: CrudConfig = {
  key: "sentence-categories",
  title: "Categorias de sentenças",
  singular: "categoria",
  icon: "folder-outline",
  resource: "sentence_categories",
  rpc: {
    list: "sentenceCategories.list",
    create: "sentenceCategories.create",
    update: "sentenceCategories.update",
    remove: "sentenceCategories.delete",
    setStatus: "sentenceCategories.setStatus",
    bulkRemove: "sentenceCategories.bulkDelete",
  },
  paramFilters: ["status"],
  sorts: sortsOf([
    ["name", "Nome"],
    ["code", "Código"],
    ["status", "Status"],
  ]),
  filters: [{ key: "status", label: "Status", type: "status" }],
  fields: [
    activeField("Categoria ativa"),
    { key: "code", label: "Código", type: "text", required: true, placeholder: "Código único" },
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome da categoria" },
  ],
  row: { title: (item) => text(item.name), subtitle: (item) => text(item.code), active: statusOf },
}

export const SCHEDULE_LABELS: Record<string, string> = {
  NONE: "Sem execução programada",
  EVERY_3H: "3h",
  EVERY_6H: "6h",
  EVERY_12H: "12h",
  DAILY: "1 dia",
  WEEKLY: "1 Semana",
  MONTHLY: "1 Mês",
}
const BACKUP_STATUS: Record<string, { label: string; color: string }> = {
  RUNNING: { label: "Em andamento", color: "#3b82f6" },
  ERROR: { label: "Erro", color: "#ef4444" },
  DONE: { label: "Concluído", color: "#22c55e" },
}
const WITH_TIME = new Set(["DAILY", "WEEKLY", "MONTHLY"])
const scheduled = (values: Record<string, unknown>) => !!values.schedule && values.schedule !== "NONE"
const contextNumber = (key: string, label: string): FieldDef => ({
  key,
  label,
  type: "number",
  required: true,
  defaultValue: "1",
  section: "Contexto",
})

export const backupFilters: CrudConfig = {
  key: "backups",
  title: "Filtros para backup",
  singular: "filtro para backup",
  icon: "filter-outline",
  resource: "filters",
  rpc: {
    list: "filters.list",
    create: "filters.create",
    update: "filters.update",
    remove: "filters.delete",
    setStatus: "filters.setStatus",
    bulkRemove: "filters.bulkDelete",
  },
  paramFilters: ["clientId", "status", "notRequiredLicense", "codColigadaSentenca", "codSistemaSentenca"],
  sorts: sortsOf([
    ["filter", "Filtro"],
    ["status", "Status"],
  ]),
  filters: [
    { key: "clientId", label: "Cliente", type: "select", options: { rpc: "filters.filterClients" } },
    { key: "status", label: "Ativo", type: "select", options: YES_NO },
    { key: "notRequiredLicense", label: "Utiliza métodos sem licenças", type: "select", options: YES_NO },
    {
      key: "codColigadaSentenca",
      label: "Coligada da sentença",
      type: "select",
      options: { rpc: "filters.coligadaOptions" },
    },
    { key: "codSistemaSentenca", label: "Sistema da sentença", type: "select", options: { rpc: "filters.sistemaCodeOptions" } },
  ],
  listActions: [
    { label: "Importar sentenças padrões", icon: "download-outline", href: "/totvs/import-sentences", action: "update" },
  ],
  fields: [
    activeField("Filtro para backup ativo"),
    {
      key: "clientId",
      label: "Cliente",
      type: "select",
      required: true,
      options: { rpc: "filters.clientOptions" },
      onChangeSet: () => ({ tbcId: "" }),
    },
    {
      key: "tbcId",
      label: "TBC",
      type: "select",
      required: true,
      options: {
        rpc: "filters.tbcOptions",
        map: (row: Item) => ({ id: row.id, name: `${nameOf(row.client)} | ${text(row.link)} | ${text(row.user)}` }),
      },
      filterOptions: (row, values) => !!values.clientId && row.clientId === values.clientId,
      hint: "Selecione o cliente primeiro",
    },
    { key: "filter", label: "Filtro", type: "text", required: true, defaultValue: "CODSENTENCA LIKE 'RB%'" },
    { key: "codColigadaSentenca", label: "Cód. Coligada Sentença", type: "number", required: true, placeholder: "00001" },
    {
      key: "codSistemaSentenca",
      label: "Cód. Sistema Sentença",
      type: "select",
      required: true,
      options: {
        rpc: "filters.systemOptions",
        map: (row: Item) => ({
          id: text(row.code),
          name: `${text(row.code)} - ${text(row.internalName)} (${text(row.externalName)})`,
        }),
      },
    },
    {
      key: "schedule",
      label: "Agendamento",
      type: "select",
      defaultValue: "NONE",
      options: Object.entries(SCHEDULE_LABELS).map(([id, name]) => ({ id, name })),
    },
    {
      key: "scheduleCategoryId",
      label: "Categoria",
      type: "select",
      required: true,
      options: { rpc: "filters.categoryOptions" },
      visible: scheduled,
    },
    {
      key: "scheduleTime",
      label: "Horário da execução",
      type: "time",
      required: true,
      visible: (values) => WITH_TIME.has(text(values.schedule)),
    },
    contextNumber("coligateContext", "Código da coligada"),
    contextNumber("branchContext", "Código da filial"),
    contextNumber("levelEducationContext", "Nível de ensino"),
    { key: "codSystemContext", label: "Código do sistema", type: "text", required: true, defaultValue: "S" },
    { key: "userContext", label: "Código do usuário", type: "text", required: true, placeholder: "Usuário de contexto" },
  ],
  toValues: (item) => ({
    ...item,
    coligateContext: String(item.coligateContext ?? ""),
    branchContext: String(item.branchContext ?? ""),
    levelEducationContext: String(item.levelEducationContext ?? ""),
    codColigadaSentenca: text(item.codColigadaSentenca),
    codSistemaSentenca: text(item.codSistemaSentenca),
    scheduleTime: text(item.scheduleTime),
    scheduleCategoryId: text(item.scheduleCategoryId),
  }),
  toBody: (values) =>
    scheduled(values) ? values : { ...values, scheduleTime: "", scheduleCategoryId: "" },
  row: {
    title: (item) => text(item.filter),
    subtitle: (item) => [nameOf(item.client), nameOf(item.tbc)].filter(Boolean).join(" · "),
    color: (item) => colorIn(item.client),
    active: statusOf,
    lines: (item) => {
      const schedule = text(item.schedule)
      const category = nameOf(item.scheduleCategory)
      const by = nameOf(item.lastBackupBy)
      return [
        `[${text(item.codColigadaSentenca)};${text(item.codSistemaSentenca)}]`,
        schedule && schedule !== "NONE"
          ? `Agendado: ${SCHEDULE_LABELS[schedule] ?? schedule}${item.scheduleTime ? ` às ${text(item.scheduleTime)}` : ""}${category ? ` · ${category}` : ""}`
          : "",
        item.lastBackupAt ? `Último backup: ${formatDateTime(text(item.lastBackupAt))}${by ? ` · ${by}` : ""}` : "",
      ].filter(Boolean)
    },
    badges: (item) => {
      const status = BACKUP_STATUS[text(item.lastBackupStatus)]
      return [status ?? { label: "Nunca executado", color: "#6b7280" }]
    },
    open: (item, can) =>
      can("backups", "read") ? { pathname: "/totvs/backups/[filterId]", params: { filterId: item.id } } : null,
  },
  actions: (item, can) => [
    ...(can("backups", "read")
      ? [{ label: "Backups", href: { pathname: "/totvs/backups/[filterId]" as const, params: { filterId: item.id } } }]
      : []),
  ],
}

const options = (name: string): OptionSource => ({ rpc: name })

export const soapEndpointTypes: CrudConfig = {
  key: "soap-endpoints",
  title: "Endpoints SOAP",
  singular: "tipo de endpoint",
  icon: "git-network-outline",
  resource: "soap_endpoints",
  writeAction: "manage",
  rpc: {
    list: "soapEndpoints.types",
    create: "soapEndpoints.createType",
    update: "soapEndpoints.updateType",
    remove: "soapEndpoints.deleteType",
  },
  paramFilters: ["type", "suffix", "method", "active"],
  sorts: sortsOf([
    ["type", "Tipo"],
    ["label", "Label"],
    ["suffix", "Suffix"],
    ["active", "Status"],
  ]),
  filters: [
    { key: "type", label: "Tipo", type: "select", options: options("soapEndpoints.typeOptions") },
    { key: "suffix", label: "Suffix", type: "select", options: options("soapEndpoints.suffixOptions") },
    { key: "method", label: "Método", type: "select", options: options("soapEndpoints.methodOptions") },
    { key: "active", label: "Status", type: "select", options: [{ id: "true", name: "Ativo" }, { id: "false", name: "Inativo" }] },
  ],
  fields: [
    { key: "active", label: "Tipo ativo", type: "switch", defaultValue: true },
    { key: "type", label: "Tipo", type: "text", required: true, placeholder: "Ex: NOTAFISCAL" },
    { key: "label", label: "Label", type: "text", required: true, placeholder: "Ex: Nota Fiscal" },
    { key: "suffix", label: "Suffix", type: "text", required: true, placeholder: "Ex: nota_fiscal" },
  ],
  row: {
    title: (item) => text(item.label),
    subtitle: (item) => `${text(item.type)} · ${text(item.suffix)}`,
    active: (item) => item.active === true,
    lines: (item) => [`${Array.isArray(item.methods) ? item.methods.length : 0} método(s)`],
  },
  links: (item) => [{ label: "Métodos", href: `/crud/soap-methods?filter_endpointTypeId=${item.id}` }],
}

export const soapEndpointMethods: CrudConfig = {
  key: "soap-methods",
  title: "Métodos do endpoint",
  singular: "método",
  icon: "code-slash-outline",
  resource: "soap_endpoints",
  writeAction: "manage",
  rpc: {
    list: "soapEndpoints.methods",
    create: "soapEndpoints.createMethod",
    update: "soapEndpoints.updateMethod",
    remove: "soapEndpoints.deleteMethod",
  },
  listArgs: (filters) => [filters.endpointTypeId ?? ""],
  presetFromFilters: ["endpointTypeId"],
  sorts: sortsOf([
    ["sortOrder", "Ordem"],
    ["method", "Método"],
    ["label", "Label"],
    ["active", "Status"],
  ]),
  fields: [
    // Comes from the type the list was opened for.
    { key: "endpointTypeId", label: "Tipo de endpoint", type: "text", visible: () => false },
    { key: "active", label: "Método ativo", type: "switch", defaultValue: true },
    { key: "method", label: "Método", type: "text", required: true, placeholder: "Ex: GETSCHEMA" },
    { key: "label", label: "Label", type: "text", required: true, placeholder: "Ex: Obter Schema" },
    { key: "sortOrder", label: "Ordem", type: "number", defaultValue: "0" },
  ],
  toValues: (item) => ({ ...item, sortOrder: String(item.sortOrder ?? 0) }),
  row: {
    title: (item) => text(item.label),
    subtitle: (item) => text(item.method),
    active: (item) => item.active === true,
    lines: (item) => [`Ordem ${String(item.sortOrder ?? 0)}`],
  },
}
