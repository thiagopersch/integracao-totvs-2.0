/**
 * The registry screens rendered by the generic CRUD (src/app/crud/[entity]). Each mirrors its web
 * table (components/shared/<x>-table.tsx): same sortable columns, filters, dialog fields and field
 * names posted to the same action.
 */
import { rubeusAccounts } from "./rubeus"
import {
  dataservers,
  dataSourceCategories,
  dataSources,
  dictionary,
  processes,
  systems,
  tableLinks,
} from "./knowledge"
import { formatCurrency, formatDate, formatHours, formatNumber, parseDecimal } from "@/lib/format"
import { formatPhone } from "@/lib/masks"

import { backupFilters, sentenceCategories, sentences, soapEndpointMethods, soapEndpointTypes, tbcs } from "./totvs"
import type { CrudConfig, FieldDef, Item } from "./types"

const sortsOf = (columns: [field: string, label: string][]) =>
  columns.flatMap(([field, label]) => [
    { id: `${field}:asc`, name: `${label} (crescente)` },
    { id: `${field}:desc`, name: `${label} (decrescente)` },
  ])

const NAME_SORTS = [
  { id: "name:asc", name: "Nome (A–Z)" },
  { id: "name:desc", name: "Nome (Z–A)" },
]

const text = (value: unknown) => (typeof value === "string" ? value : "")
const colorOf = (item: Item) => (typeof item.color === "string" ? item.color : undefined)
const statusOf = (item: Item) => item.status !== false

/** Money / percentage typed as "1.234,56" → the number string the actions parse. */
const decimalString = (value: unknown) => {
  const n = parseDecimal(text(value))
  return Number.isFinite(n) ? String(n) : ""
}
const decimalText = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? formatNumber(value, 2, true) : ""

/** Cadastros › Classificação › Tags — tag-table.tsx (name + color). */
const tags: CrudConfig = {
  key: "tags",
  title: "Tags",
  singular: "tag",
  icon: "pricetag-outline",
  resource: "tags",
  rpc: { list: "tags.list", create: "tags.create", update: "tags.update", remove: "tags.delete", bulkRemove: "tags.bulkDelete" },
  sorts: NAME_SORTS,
  fields: [
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome da tag" },
    { key: "color", label: "Cor", type: "color", defaultValue: "random" },
  ],
  row: { title: (item) => text(item.name), color: colorOf },
  emptyIcon: "pricetags-outline",
}

/** Cadastros › Classificação › Tipos de demanda — demand-type-table.tsx. */
const demandTypes: CrudConfig = {
  key: "demand-types",
  title: "Tipos de demanda",
  singular: "tipo de demanda",
  icon: "pricetags-outline",
  resource: "demand_types",
  rpc: {
    list: "demandTypes.list",
    create: "demandTypes.create",
    update: "demandTypes.update",
    remove: "demandTypes.delete", bulkRemove: "demandTypes.bulkDelete",
  },
  sorts: sortsOf([
    ["name", "Nome"],
    ["description", "Observação"],
  ]),
  fields: [
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome do tipo" },
    { key: "color", label: "Cor", type: "color", defaultValue: "random" },
    { key: "description", label: "Observação", type: "textarea", placeholder: "Observação" },
  ],
  toValues: (item) => ({ ...item, description: text(item.description) }),
  row: { title: (item) => text(item.name), subtitle: (item) => text(item.description) || undefined, color: colorOf },
}

/** Cadastros › Clientes › Filiais — branch-table.tsx. The client of a filial never changes. */
const branches: CrudConfig = {
  key: "branches",
  title: "Filiais",
  singular: "filial",
  icon: "git-network-outline",
  resource: "branches",
  rpc: {
    list: "branches.list",
    create: "branches.create",
    update: "branches.update",
    remove: "branches.delete", bulkRemove: "branches.bulkDelete",
    setStatus: "branches.setStatus",
  },
  listArgs: (filters) => [filters.clientId ? filters.clientId.split(",") : []],
  sorts: sortsOf([
    ["name", "Nome"],
    ["code", "Código"],
    ["client", "Cliente"],
    ["status", "Status"],
  ]),
  filters: [
    { key: "clientId", label: "Clientes", type: "select", multiple: true, options: { rpc: "branches.clientOptions" } },
  ],
  fields: [
    { key: "status", label: "Filial ativa", type: "switch", defaultValue: true },
    {
      key: "clientId",
      label: "Cliente",
      type: "select",
      required: true,
      only: "create",
      options: { rpc: "branches.clientOptions" },
    },
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome da filial" },
    { key: "code", label: "Código", type: "text", placeholder: "Ex.: 1 (CODFILIAL)" },
    { key: "color", label: "Cor", type: "color", defaultValue: "random" },
  ],
  toValues: (item) => ({ ...item, code: text(item.code) }),
  row: {
    title: (item) => text(item.name),
    subtitle: (item) => {
      const client = (item.client as { name?: string } | undefined)?.name
      return [client, text(item.code) && `Código ${text(item.code)}`].filter(Boolean).join(" · ") || undefined
    },
    color: colorOf,
    active: statusOf,
  },
}

/** Only the filiais of the chosen clients (same rule as the web forms). */
const branchField = (rpcName: string): FieldDef => ({
  key: "branchIds",
  label: "Filiais",
  type: "multiselect",
  counted: true,
  hint: "Nenhuma marcada = todas as filiais do cliente.",
  options: { rpc: rpcName },
  filterOptions: (row, values) => Array.isArray(values.clientIds) && values.clientIds.includes(row.clientId),
})

/** [] would be left out of the body and read as "keep"; "" clears, and other clients' filiais are dropped. */
const withBranchIds = (values: Record<string, unknown>) => {
  const ids = Array.isArray(values.branchIds) ? values.branchIds : []
  return { ...values, branchIds: ids.length ? ids : "" }
}

/** Cadastros › Equipe › Setores — department-table.tsx (clients → requesters cascade). */
const departments: CrudConfig = {
  key: "departments",
  title: "Setores",
  singular: "setor",
  icon: "business-outline",
  resource: "departments",
  rpc: {
    list: "departments.list",
    create: "departments.create",
    update: "departments.update",
    remove: "departments.delete", bulkRemove: "departments.bulkDelete",
  },
  // The page reads the client filter as its own argument (not inside ListParams.filters).
  listArgs: (filters) => [
    filters.clientId ? filters.clientId.split(",") : [],
    filters.branchId ? filters.branchId.split(",") : [],
  ],
  sorts: sortsOf([
    ["name", "Nome"],
    ["description", "Descrição"],
  ]),
  filters: [
    {
      key: "clientId",
      label: "Clientes",
      type: "select",
      multiple: true,
      options: { rpc: "departments.clientOptions" },
    },
    { key: "branchId", label: "Filiais", type: "select", multiple: true, options: { rpc: "departments.branchOptions" } },
  ],
  fields: [
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome do setor" },
    {
      key: "clientIds",
      label: "Clientes",
      type: "multiselect",
      counted: true,
      options: { rpc: "departments.clientOptions" },
    },
    branchField("departments.branchOptions"),
    {
      key: "requesterIds",
      label: "Solicitantes",
      type: "multiselect",
      counted: true,
      hint: "Só aparecem os solicitantes dos clientes escolhidos.",
      options: { rpc: "departments.requesterOptions" },
      filterOptions: (row, values) => {
        const chosen = Array.isArray(values.clientIds) ? (values.clientIds as string[]) : []
        const clientIds = Array.isArray(row.clientIds) ? (row.clientIds as string[]) : []
        return clientIds.some((id) => chosen.includes(id))
      },
    },
    { key: "description", label: "Descrição", type: "textarea", placeholder: "Descrição (opcional)" },
    { key: "color", label: "Cor", type: "color", defaultValue: "random" },
  ],
  toValues: (item) => ({
    ...item,
    description: text(item.description),
    clientIds: ((item.departmentClients as { client: { id: string } }[] | undefined) ?? []).map((dc) => dc.client.id),
    requesterIds: ((item.departmentRequesters as { requester: { id: string } }[] | undefined) ?? []).map(
      (dr) => dr.requester.id
    ),
    branchIds: ((item.departmentBranches as { branch: { id: string } }[] | undefined) ?? []).map((db) => db.branch.id),
  }),
  toBody: withBranchIds,
  row: {
    title: (item) => text(item.name),
    subtitle: (item) => {
      const names = ((item.departmentClients as { client: { name: string } }[] | undefined) ?? []).map(
        (dc) => dc.client.name
      )
      return names.length ? names.join(", ") : text(item.description) || undefined
    },
    color: colorOf,
  },
}

/** Cadastros › Equipe › Solicitantes — requester-table.tsx. */
const requesters: CrudConfig = {
  key: "requesters",
  title: "Solicitantes",
  singular: "solicitante",
  icon: "person-add-outline",
  resource: "requesters",
  rpc: {
    list: "requesters.list",
    create: "requesters.create",
    update: "requesters.update",
    remove: "requesters.delete", bulkRemove: "requesters.bulkDelete",
    setStatus: "requesters.setStatus",
  },
  paramFilters: ["status"],
  sorts: sortsOf([
    ["name", "Nome"],
    ["email", "E-mail"],
    ["phone", "Telefone"],
    ["status", "Status"],
  ]),
  listArgs: (filters) => [filters.branchId ? filters.branchId.split(",") : []],
  filters: [
    { key: "branchId", label: "Filiais", type: "select", multiple: true, options: { rpc: "requesters.branchOptions" } },
    { key: "status", label: "Status", type: "status" },
  ],
  fields: [
    { key: "status", label: "Solicitante ativo", type: "switch", defaultValue: true },
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome do solicitante" },
    {
      key: "clientIds",
      label: "Clientes",
      type: "multiselect",
      counted: true,
      options: { rpc: "requesters.clientOptions" },
    },
    branchField("requesters.branchOptions"),
    { key: "email", label: "E-mail", type: "email", placeholder: "email@exemplo.com" },
    { key: "phone", label: "Telefone", type: "phone", placeholder: "(00) 00000-0000" },
    { key: "color", label: "Cor", type: "color", defaultValue: "random" },
  ],
  toValues: (item) => ({
    ...item,
    email: text(item.email),
    phone: formatPhone(text(item.phone)),
    clientIds: ((item.requesterClients as { client: { id: string } }[] | undefined) ?? []).map((rc) => rc.client.id),
    branchIds: ((item.requesterBranches as { branch: { id: string } }[] | undefined) ?? []).map((rb) => rb.branch.id),
  }),
  toBody: withBranchIds,
  row: {
    title: (item) => text(item.name),
    subtitle: (item) => [text(item.email), formatPhone(text(item.phone))].filter(Boolean).join(" · ") || undefined,
    color: colorOf,
    active: statusOf,
  },
}

/** Cadastros › Equipe › Analistas — analyst-table.tsx (identificação, função, visual). */
const analysts: CrudConfig = {
  key: "analysts",
  title: "Analistas",
  singular: "analista",
  icon: "person-circle-outline",
  resource: "analysts",
  rpc: {
    list: "analysts.list",
    create: "analysts.create",
    update: "analysts.update",
    remove: "analysts.delete", bulkRemove: "analysts.bulkDelete",
    setStatus: "analysts.setStatus",
  },
  paramFilters: ["status"],
  sorts: sortsOf([
    ["name", "Nome"],
    ["role", "Cargo"],
    ["team", "Time"],
    ["level", "Nível"],
    ["status", "Status"],
  ]),
  filters: [{ key: "status", label: "Status", type: "status" }],
  fields: [
    { key: "status", label: "Analista ativo", type: "switch", defaultValue: true },
    { key: "name", label: "Nome", type: "text", required: true, placeholder: "Nome do analista" },
    { key: "email", label: "E-mail", type: "email", required: true, placeholder: "email@exemplo.com" },
    { key: "phone", label: "Telefone", type: "phone", placeholder: "(00) 00000-0000" },
    { key: "role", label: "Cargo", type: "text", placeholder: "Ex: Analista" },
    { key: "team", label: "Time", type: "text", placeholder: "Ex: Suporte" },
    { key: "hourlyRate", label: "Valor/hora (R$)", type: "money", required: true, placeholder: "0,00" },
    { key: "excessHourlyRate", label: "Valor/hora excedente (R$)", type: "money", required: true, placeholder: "0,00" },
    {
      key: "taxRate",
      label: "Alíquota de desconto (%)",
      type: "money",
      placeholder: "0,00",
      hint: "Percentual de imposto que o analista paga sobre o valor bruto. O dashboard financeiro usa para calcular o líquido.",
    },
    {
      key: "level",
      label: "Nível",
      type: "select",
      required: true,
      defaultValue: "1",
      options: [1, 2, 3, 4, 5].map((l) => ({ id: String(l), name: String(l) })),
    },
    { key: "color", label: "Cor", type: "color", defaultValue: "random" },
  ],
  toValues: (item) => ({
    ...item,
    email: text(item.email),
    phone: formatPhone(text(item.phone)),
    role: text(item.role),
    team: text(item.team),
    hourlyRate: decimalText(item.hourlyRate),
    excessHourlyRate: decimalText(item.excessHourlyRate),
    taxRate: decimalText(item.taxRate),
    level: String(item.level ?? 1),
  }),
  toBody: (values) => ({
    ...values,
    hourlyRate: decimalString(values.hourlyRate),
    excessHourlyRate: decimalString(values.excessHourlyRate),
    taxRate: decimalString(values.taxRate),
  }),
  row: {
    title: (item) => text(item.name),
    subtitle: (item) =>
      [text(item.role), text(item.team), item.level ? `Nível ${item.level}` : ""].filter(Boolean).join(" · ") ||
      undefined,
    color: colorOf,
    active: statusOf,
  },
}

/** Mirrors lib/missing-contact.ts. */
function missingContact(item: Item): string | null {
  const email = !text(item.email).trim()
  const phone = !text(item.phone).trim()
  if (email && phone) return "Sem e-mail e telefone"
  if (email) return "Sem e-mail"
  if (phone) return "Sem telefone"
  return null
}

const YES_NO = [
  { id: "true", name: "Sim" },
  { id: "false", name: "Não" },
]

/** Cadastros › Clientes — client-table.tsx (tabs Identificação / TOTVS / Visual / Complementares). */
const clients: CrudConfig = {
  key: "clients",
  title: "Clientes",
  singular: "cliente",
  icon: "people-outline",
  resource: "clients",
  rpc: {
    list: "clients.list",
    create: "clients.create",
    update: "clients.update",
    remove: "clients.delete",
    setStatus: "clients.setStatus",
  },
  paramFilters: ["status", "favorite", "hasImage"],
  sorts: sortsOf([
    ["name", "Nome"],
    ["linkCrm", "Link CRM"],
    ["email", "E-mail"],
    ["status", "Status"],
  ]),
  filters: [
    { key: "favorite", label: "Favoritos", type: "select", options: YES_NO },
    { key: "hasImage", label: "Possui imagem", type: "select", options: YES_NO },
    { key: "status", label: "Status", type: "status" },
  ],
  fields: [
    { key: "favorite", label: "Favorito", type: "switch", section: "Identificação", defaultValue: false },
    { key: "status", label: "Cliente ativo", type: "switch", section: "Identificação", defaultValue: true },
    {
      key: "name",
      label: "Nome",
      type: "text",
      required: true,
      placeholder: "Nome do cliente",
      section: "Identificação",
    },
    {
      key: "legalName",
      label: "Razão Social",
      type: "text",
      placeholder: "Razão social (opcional)",
      section: "Identificação",
    },
    {
      key: "document",
      label: "CPF/CNPJ",
      type: "document",
      placeholder: "Documento (opcional)",
      section: "Identificação",
    },
    {
      key: "responsible",
      label: "Responsável",
      type: "text",
      placeholder: "Responsável (opcional)",
      section: "Identificação",
    },
    { key: "email", label: "E-mail", type: "email", placeholder: "email@exemplo.com", section: "Identificação" },
    { key: "phone", label: "Telefone", type: "phone", placeholder: "(00) 00000-0000", section: "Identificação" },
    { key: "linkCrm", label: "Link CRM", type: "url", placeholder: "https://crm.exemplo.com", section: "TOTVS" },
    { key: "site", label: "Site", type: "url", placeholder: "https://site.com.br", section: "TOTVS" },
    {
      key: "image",
      label: "Logo",
      type: "image",
      section: "Visual",
      accept: ["image/webp", "image/svg+xml", "image/jpeg", "image/png"],
      maxBytes: 2 * 1024 * 1024,
      hint: "Dimensão recomendada de 165 x 45 pixels. WEBP, SVG, JPEG e PNG de no máximo 2MB.",
    },
    {
      key: "favicon",
      label: "Favicon",
      type: "image",
      section: "Visual",
      accept: ["image/jpeg", "image/png", "image/x-icon", "image/vnd.microsoft.icon"],
      maxBytes: 2 * 1024 * 1024,
      hint: "Dimensão recomendada de 32 x 32 pixels. JPEG, PNG e ICO de no máximo 2MB.",
    },
    {
      key: "color",
      label: "Cor",
      type: "color",
      section: "Visual",
      defaultValue: "#22c55e",
      hint: "A cor norteia a identidade visual do sistema entre títulos, botões e ícones de todas as páginas.",
    },
    {
      key: "background",
      label: "Background",
      type: "image",
      section: "Visual",
      accept: ["image/webp", "image/jpeg", "image/png", "image/svg+xml"],
      maxBytes: 5 * 1024 * 1024,
      hint: "Dimensão recomendada de 1920 x 1080 pixels. WEBP, JPEG ou PNG de no máximo 5MB.",
    },
    {
      key: "notes",
      label: "Observações",
      type: "textarea",
      placeholder: "Observações (opcional)",
      section: "Complementares",
    },
  ],
  toValues: (item) => ({
    ...item,
    legalName: text(item.legalName),
    document: text(item.document),
    responsible: text(item.responsible),
    email: text(item.email),
    phone: formatPhone(text(item.phone)),
    linkCrm: text(item.linkCrm),
    site: text(item.site),
    notes: text(item.notes),
    image: text(item.image),
    favicon: text(item.favicon),
    background: text(item.background),
    favorite: item.favorite === true,
    status: item.status !== false,
  }),
  row: {
    title: (item) => `${item.favorite ? "★ " : ""}${text(item.name)}`,
    subtitle: (item) => [text(item.email), text(item.linkCrm)].filter(Boolean).join(" · ") || undefined,
    color: colorOf,
    active: statusOf,
    badges: (item) => {
      const badges: { label: string; color: string }[] = []
      const missing = missingContact(item)
      if (missing) badges.push({ label: missing, color: "#d97706" })
      if (item.pendingContractType) badges.push({ label: "Contrato sem tipo", color: "#dc2626" })
      return badges
    },
    open: (item, can) =>
      can("client_dashboard", "view") ? { pathname: "/clients/[id]", params: { id: item.id } } : null,
  },
  links: (item, can) => [
    { label: "Histórico de gerações", href: { pathname: "/clients/[id]/history", params: { id: item.id } } },
    ...(can("branches")
      ? [{ label: "Filiais", href: { pathname: "/crud/[entity]", params: { entity: "branches", filter_clientId: item.id } } as const }]
      : []),
    ...(can("contracts")
      ? [{ label: "Contratos", href: { pathname: "/crud/[entity]", params: { entity: "contracts", filter_clientId: item.id } } as const }]
      : []),
    ...(can("agenda")
      ? [{ label: "Reuniões", href: { pathname: "/clients/[id]/meetings", params: { id: item.id } } as const }]
      : []),
    ...(can("ps_log_analysis", "execute")
      ? [
          {
            label: "Logs Inscrições e matrículas",
            href: { pathname: "/clients/[id]/logs", params: { id: item.id } } as const,
          },
        ]
      : []),
  ],
}

/** Contract status / type labels and colors — contract-table.tsx. */
export const CONTRACT_STATUS: Record<string, { name: string; color: string }> = {
  ACTIVE: { name: "Ativo", color: "#22c55e" },
  SUSPENDED: { name: "Suspenso", color: "#f97316" },
  EXPIRED: { name: "Expirado", color: "#6b7280" },
  CANCELLED: { name: "Cancelado", color: "#ef4444" },
}
export const CONTRACT_TYPES: Record<string, { name: string; description: string }> = {
  COMMIT: { name: "Commit", description: "As horas são resetadas automaticamente a cada mês." },
  CLOSED_SCOPE: {
    name: "Escopo fechado",
    description: "Escopo de horas fechado, contado de forma contínua (não reseta a cada mês).",
  },
}
const ymd = (value: unknown) => (typeof value === "string" ? value.slice(0, 10) : "")

/** Operação › Contratos — the form of contract-table.tsx (tabs stacked as sections). The list is
 *  the dedicated screen src/app/contracts/index.tsx (month consumption, extra hours, resend). */
const contracts: CrudConfig = {
  key: "contracts",
  title: "Contratos",
  singular: "contrato",
  icon: "document-text-outline",
  resource: "contracts",
  rpc: { list: "contracts.list", create: "contracts.create", update: "contracts.update", remove: "contracts.delete" },
  paramFilters: ["status", "type", "clientId"],
  period: true,
  presetFromFilters: ["clientId"],
  note: (meta) => (typeof meta.usageMonthLabel === "string" ? `Consumo de ${meta.usageMonthLabel}` : undefined),
  filters: [
    { key: "clientId", label: "Cliente", type: "select", options: { rpc: "contracts.clientOptions" } },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: Object.entries(CONTRACT_STATUS).map(([id, st]) => ({ id, name: st.name, color: st.color })),
    },
    {
      key: "type",
      label: "Tipo",
      type: "select",
      options: [
        ...Object.entries(CONTRACT_TYPES).map(([id, t]) => ({ id, name: t.name })),
        { id: "NONE", name: "Não informado" },
      ],
    },
  ],
  sorts: sortsOf([
    ["contractedHours", "Horas contratadas"],
    ["monthlyValue", "Valor mensal"],
    ["usagePercent", "Consumo"],
    ["startDate", "Início"],
    ["endDate", "Término"],
    ["type", "Tipo"],
    ["status", "Status"],
  ]),
  fields: [
    { key: "clientId", label: "Cliente", type: "select", required: true, section: "Identificação", options: { rpc: "contracts.clientOptions" } },
    {
      key: "type",
      label: "Tipo do contrato",
      type: "select",
      required: true,
      placeholder: "Selecione o tipo",
      hintOf: (values) => CONTRACT_TYPES[text(values.type)]?.description,
      options: Object.entries(CONTRACT_TYPES).map(([id, t]) => ({ id, name: t.name, subtitle: t.description })),
    },
    { key: "contractedHours", label: "Horas contratadas", type: "money", required: true, defaultValue: "40", placeholder: "0,00", labelOf: (values) => (values.type === "CLOSED_SCOPE" ? "Horas do escopo" : "Horas contratadas") },
    {
      key: "monthlyValue",
      label: "Valor mensal (R$)",
      type: "money",
      placeholder: "0,00",
      hint: "Quanto o cliente paga por mês por este contrato (R$). Base da receita, margem e ROI no dashboard financeiro.",
    },
    {
      key: "status",
      label: "Status",
      type: "select",
      required: true,
      defaultValue: "ACTIVE",
      options: Object.entries(CONTRACT_STATUS).map(([id, s]) => ({ id, name: s.name, color: s.color })),
    },
    { key: "analystIds", label: "Analistas", type: "multiselect", counted: true, options: { rpc: "contracts.analystOptions" } },
    { key: "startDate", label: "Início", type: "date", required: true, defaultValue: "today", section: "Vigência" },
    { key: "endDate", label: "Término (opcional)", type: "date" },
    {
      key: "notifyClient",
      label: "Notificar cliente por e-mail",
      type: "switch",
      section: "Notificações",
      hint: "Envia ao cliente os alertas de consumo (80%, 85%, 90%, 95% e 100% das horas do mês), com o e-mail de alertas em cópia.",
    },
    { key: "notes", label: "Observações", type: "textarea", placeholder: "Observações (opcional)", section: "Info. complementares" },
  ],
  toValues: (item) => {
    const client = item.client as { id?: string } | undefined
    const analysts = (item.contractAnalysts as { analyst: { id: string } }[] | undefined) ?? []
    return {
      ...item,
      clientId: client?.id ?? "",
      type: text(item.type),
      contractedHours: decimalText(item.contractedHours),
      monthlyValue: decimalText(item.monthlyValue),
      startDate: ymd(item.startDate),
      endDate: ymd(item.endDate),
      notes: text(item.notes),
      notifyClient: item.notifyClient === true,
      analystIds: analysts.map((a) => a.analyst.id),
    }
  },
  toBody: (values) => ({
    ...values,
    contractedHours: decimalString(values.contractedHours),
    monthlyValue: decimalString(values.monthlyValue),
  }),
  row: {
    title: (item) => text((item.client as { name?: string } | undefined)?.name),
    color: (item) => (item.client as { color?: string } | undefined)?.color,
    subtitle: (item) => {
      const type = CONTRACT_TYPES[text(item.type)]?.name ?? "Tipo não informado"
      const end = ymd(item.endDate)
      return `${type} · ${formatDate(ymd(item.startDate))}${end ? ` até ${formatDate(end)}` : ""}`
    },
    badges: (item) => {
      const status = CONTRACT_STATUS[text(item.status)]
      return [
        ...(status ? [{ label: status.name, color: status.color }] : []),
        ...(item.type ? [] : [{ label: "Contrato sem tipo. Ajuste o cadastro.", color: "#eab308" }]),
      ]
    },
    lines: (item, meta) => {
      const hours = Number(item.contractedHours) || 0
      const extra = Number(item.monthExtraHours) || 0
      const lines = [
        extra
          ? `Horas: ${formatNumber(hours, 2, true)} + ${formatNumber(extra, 2, true)}h extras em ${text(meta.usageMonthLabel)} · Total ${formatNumber(hours + extra, 2, true)}h`
          : `Horas contratadas: ${formatNumber(hours, 2, true)}`,
        `Valor mensal: ${typeof item.monthlyValue === "number" ? formatCurrency(item.monthlyValue) : "Não cadastrado"}`,
      ]
      const analysts =
        (item.contractAnalysts as
          | {
              analyst: { name: string; hourlyRate: number | null; excessHourlyRate: number | null }
              value: { normal: number; excess: number; total: number }
            }[]
          | undefined) ?? []
      for (const { analyst, value } of analysts) {
        const rates = `${formatCurrency(analyst.hourlyRate ?? 0)}/h${analyst.excessHourlyRate != null ? `, excedente ${formatCurrency(analyst.excessHourlyRate)}/h` : ""}`
        const cost =
          value.excess > 0
            ? `base ${formatCurrency(value.normal)} + excedente ${formatCurrency(value.excess)} = ${formatCurrency(value.total)}`
            : formatCurrency(value.total)
        lines.push(`${analyst.name} (${rates}): ${cost}`)
      }
      return lines
    },
    progress: (item, meta) => {
      const usage = item.usage as
        | {
            usedHours: number
            contractedHours: number
            percent: number
            level: keyof typeof USAGE_LEVELS
            demandHours?: number
            projectHours?: number
            baseHours?: number
            extraHours?: number
            closedScope?: boolean
            since?: string | null
          }
        | null
      if (!usage) return null
      const level = USAGE_LEVELS[usage.level] ?? USAGE_LEVELS.ok
      const month = text(meta.usageMonthLabel)
      return {
        value: usage.percent,
        color: level.color,
        label: `${formatHours(usage.usedHours)} / ${formatHours(usage.contractedHours)}`,
        caption: `${formatNumber(usage.percent, 1)}% (${level.name})`,
        details: [
          month ? `Consumo de ${month}` : "",
          usage.closedScope && usage.since ? `Escopo fechado: acumulado desde ${formatDate(ymd(usage.since))}` : "",
          usage.extraHours
            ? `Franquia ${formatHours(usage.baseHours ?? usage.contractedHours - usage.extraHours)} + extras ${formatHours(usage.extraHours)}`
            : "",
          usage.projectHours ? `Avulsas ${formatHours(usage.demandHours ?? 0)} · Projetos ${formatHours(usage.projectHours)}` : "",
        ].filter(Boolean),
      }
    },
  },
  actions: (item, can, meta) =>
    can("contracts", "update")
      ? [
          {
            label: item.type === "CLOSED_SCOPE" ? "Horas adicionais" : "Horas extras do mês",
            href: {
              pathname: "/contracts/extra-hours",
              params: {
                id: item.id,
                year: String((meta.usageMonth as { year?: number } | undefined)?.year ?? ""),
                month: String((meta.usageMonth as { month?: number } | undefined)?.month ?? ""),
                label: text(meta.usageMonthLabel),
              },
            },
            handOff: true,
          },
          {
            label: "Reenviar notificação de consumo",
            confirm: {
              title: "Reenviar notificação de consumo?",
              message: `Envia agora o e-mail de consumo de ${text(meta.usageMonthLabel)} de ${text((item.client as { name?: string } | undefined)?.name)}, seja qual for o percentual.`,
              label: "Reenviar",
            },
            rpc: { name: "contracts.resendUsage", args: [item.id, meta.usageMonth ?? null] },
            success: (result) => text((result as { message?: string } | null)?.message) || "Notificação enviada",
          },
        ]
      : [],
}

/** Contract consumption levels — lib/contract-usage.ts USAGE_LEVEL_COLORS / LABELS. */
export const USAGE_LEVELS = {
  ok: { name: "Normal", color: "#22c55e" },
  warning: { name: "Atenção", color: "#eab308" },
  critical: { name: "Crítico", color: "#f97316" },
  finished: { name: "Finalizado", color: "#3b82f6" },
  exceeded: { name: "Excedido", color: "#ef4444" },
} as const

const knowledge = [dataservers, processes, systems, dictionary, tableLinks, dataSources, dataSourceCategories]

export const CRUD_CONFIGS: Record<string, CrudConfig> = {
  [clients.key]: clients,
  [branches.key]: branches,
  [contracts.key]: contracts,
  [tags.key]: tags,
  [demandTypes.key]: demandTypes,
  [departments.key]: departments,
  [requesters.key]: requesters,
  [analysts.key]: analysts,
  [tbcs.key]: tbcs,
  [sentences.key]: sentences,
  [sentenceCategories.key]: sentenceCategories,
  [soapEndpointTypes.key]: soapEndpointTypes,
  [soapEndpointMethods.key]: soapEndpointMethods,
  [backupFilters.key]: backupFilters,
  ...Object.fromEntries(knowledge.map((config) => [config.key, config])),
  [rubeusAccounts.key]: rubeusAccounts,
}

/** Web href → generic CRUD key (the menu of "Mais" opens these). */
export const CRUD_BY_HREF: Record<string, string> = {
  "/operations/contracts": contracts.key,
  "/registry/clients": clients.key,
  "/registry/branches": branches.key,
  "/registry/tags": tags.key,
  "/registry/demand-types": demandTypes.key,
  "/registry/departments": departments.key,
  "/registry/requesters": requesters.key,
  "/registry/analysts": analysts.key,
  "/totvs/tbcs": tbcs.key,
  "/totvs/sentences": sentences.key,
  "/totvs/sentence-categories": sentenceCategories.key,
  "/totvs/soap/endpoints": soapEndpointTypes.key,
  "/totvs/backups": backupFilters.key,
  ...Object.fromEntries(knowledge.map((config) => [`/totvs/${config.key}`, config.key])),
  "/rubeus/accounts": rubeusAccounts.key,
}
