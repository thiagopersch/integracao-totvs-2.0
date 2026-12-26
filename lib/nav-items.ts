import { hasPermission } from "@/lib/permissions"
import { SETTINGS_GATES } from "@/lib/settings-tabs"

export type NavLeaf = {
  href: string
  label: string
  icon: string
  resource: string | null
  action?: string
  /** When set, any one of these opens the page (replaces resource/action). */
  anyOf?: readonly { resource: string; action: string }[]
  superAdminOnly?: boolean
  /** Static heading the item is listed under inside its module. Items of a subgroup are contiguous. */
  subgroup?: string
  /** Route still gated by proxy.ts but not listed in the sidebar (reached from another screen). */
  hidden?: boolean
}

export type NavGroup = {
  label: string
  icon: string
  items: NavLeaf[]
}

/**
 * Sidebar structure: modules (collapses) → subgroup headings → routes. A module with a single
 * visible item renders as a flat link. The URL prefix does not have to match the module (e.g.
 * /integrations/tpi lives in Totvs RM). Route gating (proxy.ts → findNavItemByPathname)
 * works off the flattened items, so regrouping never affects access control. Old URLs are
 * redirected in next.config.ts (LEGACY_ROUTES).
 */
export const navGroups: NavGroup[] = [
  {
    label: "Geral",
    icon: "LayoutDashboard",
    items: [{ href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard", resource: "dashboard", action: "view" }],
  },
  {
    label: "Operação",
    icon: "ListChecks",
    items: [
      { href: "/operations/demands", label: "Demandas", icon: "ListChecks", resource: "demands" },
      { href: "/operations/requests", label: "Solicitações", icon: "MessageSquareText", resource: "client_requests" },
      { href: "/operations/agenda", label: "Agenda", icon: "CalendarDays", resource: "agenda" },
      { href: "/operations/workload", label: "Capacidade", icon: "Gauge", resource: "workload" },
      // Opened from Cadastros › Clientes (row actions › Contratos), no longer a sidebar entry.
      { href: "/operations/contracts", label: "Contratos", icon: "FileSignature", resource: "contracts", hidden: true },
      { href: "/operations/expenses", label: "Despesas", icon: "Receipt", resource: "expenses" },
    ],
  },
  {
    label: "Projetos",
    icon: "FolderKanban",
    items: [
      {
        href: "/operations/projects",
        label: "Gestão de Projetos",
        icon: "SquareKanban",
        resource: "projects",
        action: "read",
      },
      {
        href: "/operations/projects/mapper",
        label: "Mapeador",
        icon: "Map",
        resource: "mapeador_projetos",
        action: "read",
      },
      {
        href: "/operations/projects/properties",
        label: "Propriedades",
        icon: "SlidersHorizontal",
        resource: "project_custom_fields",
        action: "read",
      },
    ],
  },
  {
    label: "Cadastros",
    icon: "Building2",
    items: [
      { href: "/registry/clients", label: "Clientes", icon: "Building2", resource: "clients", subgroup: "Clientes" },
      {
        href: "/registry/branches",
        label: "Filiais",
        icon: "Building",
        resource: "branches",
        subgroup: "Clientes",
        hidden: true,
      },
      { href: "/registry/analysts", label: "Analistas", icon: "UserCog", resource: "analysts", subgroup: "Equipe" },
      {
        href: "/registry/requesters",
        label: "Solicitantes",
        icon: "UserPlus",
        resource: "requesters",
        subgroup: "Equipe",
      },
      {
        href: "/registry/departments",
        label: "Setores",
        icon: "Building",
        resource: "departments",
        subgroup: "Equipe",
      },
      {
        href: "/registry/demand-types",
        label: "Tipos de Demanda",
        icon: "Tags",
        resource: "demand_types",
        subgroup: "Classificação",
      },
      { href: "/registry/tags", label: "Tags", icon: "Tag", resource: "tags", subgroup: "Classificação" },
    ],
  },
  {
    label: "TOTVS RM",
    icon: "Server",
    items: [
      { href: "/totvs/tbcs", label: "TBCs", icon: "Server", resource: "tbcs", subgroup: "Conexão" },
      {
        href: "/totvs/reports",
        label: "Relatórios",
        icon: "FileBarChart",
        resource: "tbc_reports",
        action: "execute",
        subgroup: "Conexão",
      },
      {
        href: "/totvs/sentences",
        label: "Sentenças padrões",
        icon: "FileText",
        resource: "sentences",
        subgroup: "Sentenças",
      },
      {
        href: "/totvs/sentence-categories",
        label: "Categorias",
        icon: "FolderTree",
        resource: "sentence_categories",
        subgroup: "Sentenças",
      },
      {
        href: "/totvs/backups",
        label: "Backups de sentenças",
        icon: "Filter",
        resource: "filters",
        subgroup: "Sentenças",
      },
      {
        href: "/totvs/soap/builder",
        label: "Construtor SOAP",
        icon: "Radio",
        resource: "soap",
        action: "execute",
        subgroup: "SOAP",
      },
      {
        href: "/totvs/soap/favorites",
        label: "Favoritos",
        icon: "Star",
        resource: "soap_favorites",
        action: "read",
        subgroup: "SOAP",
      },
      {
        href: "/totvs/soap/templates",
        label: "Templates SOAP",
        icon: "FileCode",
        resource: "soap_templates",
        action: "read",
        subgroup: "SOAP",
      },
      {
        href: "/totvs/soap/endpoints",
        label: "Endpoints",
        icon: "Settings",
        resource: "soap_endpoints",
        action: "manage",
        subgroup: "SOAP",
      },
      {
        href: "/integrations/tpi",
        label: "TPI TOTVS",
        icon: "Landmark",
        resource: "tpi",
        action: "execute",
        subgroup: "APIs TOTVS",
      },
      {
        href: "/integrations/tpc",
        label: "TPC TOTVS",
        icon: "CreditCard",
        resource: "tpc",
        action: "execute",
        subgroup: "APIs TOTVS",
      },
    ],
  },
  {
    label: "Base de conhecimento",
    icon: "Library",
    items: [
      {
        href: "/totvs/dataservers",
        label: "Dataservers",
        icon: "Database",
        resource: "dataservers",
        subgroup: "Catálogo RM",
      },
      {
        href: "/totvs/processes",
        label: "Processos",
        icon: "Workflow",
        resource: "processes",
        subgroup: "Catálogo RM",
      },
      {
        href: "/totvs/systems",
        label: "Sistemas TOTVS",
        icon: "Layers",
        resource: "sistemas",
        subgroup: "Catálogo RM",
      },
      {
        href: "/totvs/dictionary",
        label: "Dicionário de dados",
        icon: "BookOpen",
        resource: "totvs_dictionary",
        subgroup: "Catálogo RM",
      },
      {
        href: "/totvs/table-links",
        label: "Relacionamentos",
        icon: "Link2",
        resource: "totvs_table_links",
        subgroup: "Catálogo RM",
      },
      {
        href: "/totvs/data-sources",
        label: "Fontes de dados",
        icon: "Library",
        resource: "data_sources",
        subgroup: "Fontes",
      },
      {
        href: "/totvs/data-source-categories",
        label: "Categorias",
        icon: "FolderTree",
        resource: "data_source_categories",
        subgroup: "Fontes",
      },
    ],
  },
  {
    label: "Rubeus",
    icon: "GraduationCap",
    items: [
      {
        href: "/rubeus/docs",
        label: "Gerar documentação",
        icon: "FileText",
        resource: "ps_docs",
        action: "execute",
        subgroup: "Documentação",
      },
      {
        href: "/rubeus/logic-docs",
        label: "Trilhas de lógica",
        icon: "GitBranch",
        resource: "ps_logic_docs",
        action: "execute",
        subgroup: "Documentação",
      },
      {
        href: "/rubeus/sql-docs",
        label: "Documentar consultas",
        icon: "Database",
        resource: "sql_docs",
        action: "execute",
        subgroup: "Sentenças",
      },
      {
        href: "/rubeus/compare",
        label: "Comparar processos em aberto",
        icon: "GitCompare",
        resource: "ps_compare",
        action: "execute",
        subgroup: "Inscrições e matrículas",
      },
      {
        href: "/rubeus/field-search",
        label: "Buscar campos e componentes",
        icon: "SearchCode",
        resource: "ps_field_search",
        action: "execute",
        subgroup: "Inscrições e matrículas",
      },
      {
        href: "/rubeus/log-analysis",
        label: "Análise de logs",
        icon: "ScrollText",
        resource: "ps_log_analysis",
        action: "execute",
        subgroup: "Inscrições e matrículas",
      },
      {
        href: "/rubeus/form-tests",
        label: "Testes automatizados",
        icon: "FlaskConical",
        resource: "ps_ficha_test",
        action: "execute",
        subgroup: "Inscrições e matrículas",
      },
      {
        href: "/rubeus/form-monitor",
        label: "Monitor de fichas",
        icon: "Activity",
        resource: "form_monitors",
        action: "manage",
        subgroup: "Inscrições e matrículas",
      },
      {
        href: "/rubeus/integrator-logs",
        label: "Logs do Integrador",
        icon: "ScrollText",
        resource: "integrator_logs",
        action: "read",
        subgroup: "Integrador",
      },
      {
        href: "/rubeus/crm",
        label: "Contatos",
        icon: "Search",
        resource: "rubeus_crm",
        action: "search",
        subgroup: "Plataforma Rubeus",
      },
      {
        href: "/rubeus/crm/history",
        label: "Histórico de consultas",
        icon: "History",
        resource: "rubeus_crm",
        action: "history",
        subgroup: "Plataforma Rubeus",
      },
      {
        href: "/rubeus/crm/requests",
        label: "Requisições",
        icon: "Send",
        resource: "rubeus_crm",
        action: "request",
        subgroup: "Plataforma Rubeus",
      },
    ],
  },
  {
    label: "Integrações",
    icon: "Plug",
    items: [
      {
        href: "/integrations/report-schedules",
        label: "Envio de relatórios",
        icon: "CalendarClock",
        resource: "report_schedules",
        action: "read",
        subgroup: "Automações",
      },
      {
        href: "/integrations/sheet-syncs",
        label: "Planilhas Google",
        icon: "FileSpreadsheet",
        resource: "sheet_syncs",
        action: "read",
        subgroup: "Automações",
      },
      {
        href: "/integrations/webhooks",
        label: "Webhooks",
        icon: "Webhook",
        resource: "webhooks",
        action: "manage",
        subgroup: "Automações",
      },
      {
        href: "/integrations/share-links",
        label: "Links compartilhados",
        icon: "Link2",
        resource: "share_links",
        action: "read",
        subgroup: "Comunicação",
      },
      {
        href: "/integrations/message-templates",
        label: "Templates de mensagem",
        icon: "MessageSquareText",
        resource: "message_templates",
        action: "read",
        subgroup: "Comunicação",
      },
      {
        href: "/integrations/cielo",
        label: "Cielo",
        icon: "CreditCard",
        resource: "cielo",
        action: "execute",
        subgroup: "Pagamentos",
      },
    ],
  },
  {
    label: "Administração",
    icon: "ShieldCheck",
    items: [
      { href: "/admin/users", label: "Usuários", icon: "Users", resource: "users", subgroup: "Acesso" },
      {
        href: "/admin/roles",
        label: "Papéis e permissões",
        icon: "ShieldCheck",
        resource: "roles",
        subgroup: "Acesso",
      },
      // The general administrator's only: added to the menu by the dashboard layout, the page guards itself.
      { href: "/admin/organizations", label: "Organizações", icon: "Building2", resource: null, superAdminOnly: true, subgroup: "Acesso" },
      { href: "/admin/privacy", label: "Privacidade (LGPD)", icon: "UserX", resource: "privacy", action: "manage", subgroup: "Acesso" },
      {
        href: "/admin/settings",
        label: "Gerais",
        icon: "Settings",
        resource: "settings",
        action: "manage",
        anyOf: SETTINGS_GATES,
        subgroup: "Configurações",
      },
      // Live inside Gerais › Rubeus (sections of that tab); the routes stay for deep links and gating.
      {
        href: "/rubeus/routine",
        label: "Rubeus › Rotina de erros",
        icon: "CalendarClock",
        resource: "rubeus_routine",
        action: "read",
        subgroup: "Configurações",
        hidden: true,
      },
      {
        href: "/rubeus/accounts",
        label: "Rubeus › Contas Rubeus",
        icon: "KeyRound",
        resource: "rubeus_credentials",
        action: "read",
        subgroup: "Configurações",
        hidden: true,
      },
    ],
  },
  {
    label: "Conta",
    icon: "UserCircle",
    items: [
      { href: "/notifications", label: "Notificações", icon: "Bell", resource: null },
      { href: "/profile", label: "Perfil", icon: "UserCircle", resource: null },
    ],
  },
]

export function flattenNavItems(): NavLeaf[] {
  return navGroups.flatMap((g) => g.items)
}

export function findNavItemByPathname(pathname: string): NavLeaf | undefined {
  const items = flattenNavItems()
  const exact = items.find((i) => i.href === pathname)
  if (exact) return exact
  return items.filter((i) => pathname.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]
}

export function canOpenNavItem(item: NavLeaf, permissions: string[]): boolean {
  // Not a permission: only `visibleNavGroups` with `platformAdmin` lists these.
  if (item.superAdminOnly) return false
  if (item.anyOf) return item.anyOf.some((p) => hasPermission(permissions, p.resource, p.action))
  return !item.resource || hasPermission(permissions, item.resource, item.action ?? "read")
}

/** Where to send someone denied a page. Must always be a route this permission set can open —
 *  redirecting to one it can't (e.g. assuming `/dashboard`) loops forever. */
export function getFirstAllowedRoute(permissions: string[]): string {
  const allowed = flattenNavItems().find((item) => !item.hidden && item.resource && canOpenNavItem(item, permissions))
  return allowed?.href ?? "/profile"
}

/** Sidebar groups the user may see ("Conta" lives in the avatar menu). Runs on the server layout. */
export function visibleNavGroups(permissions: string[], platformAdmin = false): NavGroup[] {
  return navGroups
    .filter((g) => g.label !== "Conta")
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.hidden && (item.superAdminOnly ? platformAdmin : canOpenNavItem(item, permissions))),
    }))
    .filter((group) => group.items.length > 0)
}
