export type PermissionDef = {
  resource: string
  action: string
  name: string
  description: string
  module: string
}

const resourceLabels: Record<string, string> = {}

const crud = (resource: string, label: string, module: string): PermissionDef[] => {
  resourceLabels[resource] = label
  return [
    {
      resource,
      action: "read",
      name: `Visualizar ${label}`,
      description: `Visualizar lista de ${label.toLowerCase()}`,
      module,
    },
    { resource, action: "create", name: `Criar ${label}`, description: `Criar novos ${label.toLowerCase()}`, module },
    { resource, action: "update", name: `Editar ${label}`, description: `Editar ${label.toLowerCase()}`, module },
    { resource, action: "delete", name: `Excluir ${label}`, description: `Excluir ${label.toLowerCase()}`, module },
  ]
}

export const PERMISSIONS: PermissionDef[] = [
  ...crud("users", "Usuários", "users"),
  ...crud("roles", "Papéis e Permissões", "users"),
  ...crud("dataservers", "Dataservers", "totvs"),
  ...crud("processes", "Processos", "totvs"),
  ...crud("clients", "Clientes", "totvs"),
  {
    resource: "client_dashboard",
    action: "view",
    name: "Visualizar Dashboard do Cliente",
    description:
      "Abrir o dashboard de um cliente a partir do cadastro (cada seção ainda exige a permissão do próprio dado)",
    module: "totvs",
  },
  ...crud("tbcs", "TBCs", "totvs"),
  ...crud("filters", "Filtros para backup", "totvs"),
  ...crud("backups", "Backups", "totvs"),
  {
    resource: "backups",
    action: "restore",
    name: "Restaurar Backup",
    description: "Restaurar sentenças de backup para o TBC de destino no TOTVS RM",
    module: "totvs",
  },
  ...crud("sentence_categories", "Categorias de Sentença", "totvs"),
  ...crud("sentences", "Sentenças Padrões", "totvs"),
  ...crud("totvs_dictionary", "Dicionário de dados TOTVS", "totvs"),
  ...crud("totvs_table_links", "Relacionamentos de tabelas RM", "totvs"),
  ...crud("data_source_categories", "Categorias de Fonte de dados", "totvs"),
  ...crud("data_sources", "Fontes de dados", "totvs"),
  ...crud("sistemas", "Sistemas TOTVS", "totvs"),
  ...crud("analysts", "Analistas", "demands"),
  ...crud("contracts", "Contratos", "demands"),
  ...crud("expenses", "Despesas", "demands"),
  { resource: "expenses", action: "approve", name: "Aprovar Despesas", description: "Aprovar ou recusar despesas lançadas", module: "demands" },
  ...crud("branches", "Filiais", "demands"),
  ...crud("requesters", "Solicitantes", "demands"),
  ...crud("departments", "Setores", "demands"),
  ...crud("demand_types", "Tipos de Demanda", "demands"),
  ...crud("tags", "Tags", "demands"),
  ...crud("demands", "Demandas", "demands"),
  { resource: "client_requests", action: "read", name: "Visualizar Solicitações de Clientes", description: "Ver os pedidos abertos pelos clientes", module: "demands" },
  { resource: "client_requests", action: "update", name: "Responder Solicitações de Clientes", description: "Responder e mudar a situação dos pedidos", module: "demands" },
  { resource: "privacy", action: "manage", name: "Gerenciar dados pessoais (LGPD)", description: "Exportar e anonimizar os dados de um titular", module: "users" },
  { resource: "form_monitors", action: "manage", name: "Gerenciar monitor de fichas", description: "Cadastrar páginas de ficha para verificação periódica", module: "integrations" },
  { resource: "webhooks", action: "manage", name: "Gerenciar webhooks de saída", description: "Configurar o canal do Teams ou Slack", module: "integrations" },
  { resource: "workload", action: "read", name: "Visualizar Capacidade", description: "Ver horas, meta e tarefas em aberto por analista", module: "demands" },
  ...crud("mapeador_projetos", "Projetos Mapeados", "mapeador"),
  ...crud("mapeador_temas", "Temas do Mapeador", "mapeador"),
  ...crud("projects", "Projetos", "projects"),
  ...crud("project_tasks", "Tarefas de Projetos", "projects"),
  ...crud("project_custom_fields", "Propriedades de Projetos", "projects"),
  ...crud("message_templates", "Templates de Mensagem", "integrations"),
  ...crud("report_schedules", "Regras de Envio de Relatório", "integrations"),
  {
    resource: "report_schedules",
    action: "execute",
    name: "Disparar Envio de Relatório",
    description: "Enviar agora o relatório de demandas (e-mail com planilha XLSX) de uma regra de envio",
    module: "integrations",
  },
  ...crud("sheet_syncs", "Planilhas Google", "integrations"),
  {
    resource: "sheet_syncs",
    action: "execute",
    name: "Sincronizar Planilha Google",
    description: "Atualizar agora a planilha do Google Sheets com as demandas e horas do período",
    module: "integrations",
  },
  ...crud("share_links", "Links compartilhados", "integrations"),
  {
    resource: "share_links",
    action: "revoke",
    name: "Revogar Link compartilhado",
    description: "Cancelar definitivamente um link compartilhado ou gerar um novo link (o anterior deixa de funcionar)",
    module: "integrations",
  },
  ...crud("rubeus_credentials", "Contas Rubeus", "integrations"),
  {
    resource: "rubeus_credentials",
    action: "use",
    name: "Usar Conta Rubeus salva",
    description: "Entrar nas ferramentas Rubeus com uma conta salva, sem digitar e-mail e senha",
    module: "integrations",
  },
  ...crud("rubeus_crm_channels", "Canais/API Rubeus", "integrations"),
  {
    resource: "rubeus_crm_channels",
    action: "reveal",
    name: "Revelar token do Canal/API Rubeus",
    description: "Ver o token de um Canal/API Rubeus após confirmar e-mail e senha (cada solicitação fica registrada)",
    module: "integrations",
  },
  {
    resource: "rubeus_crm",
    action: "search",
    name: "Consultar contatos no CRM Rubeus",
    description:
      "Buscar contatos, ver oportunidades e eventos no CRM Rubeus do cliente (cada consulta fica no histórico)",
    module: "integrations",
  },
  {
    resource: "rubeus_crm",
    action: "history",
    name: "Ver histórico de consultas ao CRM Rubeus",
    description: "Ver quem consultou contatos no CRM Rubeus, de qual cliente e quando",
    module: "integrations",
  },
  {
    resource: "rubeus_crm",
    action: "request",
    name: "Executar requisições da coleção CRM Rubeus",
    description: "Executar as requisições pré-prontas do CRM Rubeus (somente leitura) com o canal salvo do cliente",
    module: "integrations",
  },
  { resource: "soap", action: "execute", name: "Executar SOAP", description: "Executar chamadas SOAP", module: "soap" },
  {
    resource: "soap",
    action: "write",
    name: "Gravar e executar no RM",
    description: "SaveRecord, DeleteRecord e processos pelo SOAP (quando exigido em Segurança)",
    module: "soap",
  },
  {
    resource: "soap",
    action: "history",
    name: "Visualizar Histórico",
    description: "Visualizar histórico SOAP",
    module: "soap",
  },
  {
    resource: "soap_favorites",
    action: "read",
    name: "Visualizar Favoritos SOAP",
    description: "Abrir a página de favoritos SOAP e remover os próprios favoritos",
    module: "soap",
  },
  {
    resource: "soap_templates",
    action: "read",
    name: "Visualizar Templates SOAP",
    description: "Abrir a página de templates SOAP e excluir templates",
    module: "soap",
  },
  {
    resource: "soap_endpoints",
    action: "manage",
    name: "Gerenciar Endpoints SOAP",
    description: "Cadastrar, editar, ativar e excluir tipos de endpoint e métodos SOAP",
    module: "soap",
  },
  {
    resource: "tbc_permissions",
    action: "read",
    name: "Validar Permissões do TBC",
    description: "Abrir a validação de permissões de perfis e dataservers de um TBC",
    module: "totvs",
  },
  {
    resource: "tbc_checklist",
    action: "read",
    name: "Visualizar Checklist do TBC",
    description: "Abrir e executar o checklist de um TBC (editar os modelos exige Editar TBCs)",
    module: "totvs",
  },
  {
    resource: "ps_logic_docs",
    action: "execute",
    name: "Gerar Trilhas de Lógica",
    description: "Gerar a documentação de lógica de um processo seletivo",
    module: "integrations",
  },
  {
    resource: "tpi",
    action: "execute",
    name: "Usar TPI TOTVS",
    description: "Testar o login e o PIX da integração TPI",
    module: "integrations",
  },
  {
    resource: "tpc",
    action: "execute",
    name: "Usar TPC TOTVS",
    description: "Consultar os dados de pagamento por cartão da integração TPC no portal do processo seletivo",
    module: "integrations",
  },
  {
    resource: "integrator_logs",
    action: "read",
    name: "Visualizar Logs do Integrador",
    description: "Abrir os logs da Integração TOTVS de um cliente (sentença, método, envio e retorno)",
    module: "integrations",
  },
  {
    resource: "cielo",
    action: "execute",
    name: "Usar Cielo",
    description: "Testar pagamentos da integração Cielo",
    module: "integrations",
  },
  {
    resource: "ai_settings",
    action: "manage",
    name: "Configurar Assistente IA",
    description: "Editar as instruções do assistente de IA",
    module: "settings",
  },
  { resource: "sql_assistant", action: "manage", name: "Gerar SQL com IA", description: "Pedir consultas à IA a partir do dicionário de dados", module: "totvs" },
  // Provider + model + key + limits of each AI assistant; the active ones take turns when one fails.
  ...crud("ai_assistants", "Assistentes IA", "settings"),
  {
    resource: "email_settings",
    action: "manage",
    name: "Configurar E-mail (SMTP)",
    description: "Alterar as configurações e o tempo limite do envio de e-mail",
    module: "settings",
  },
  {
    resource: "integrations",
    action: "execute",
    name: "Executar Integrações Externas",
    description: "Configurar a integração com o Google e ver os indicadores de integrações no dashboard",
    module: "integrations",
  },
  {
    resource: "tbc_reports",
    action: "execute",
    name: "Executar Relatórios TBC",
    description: "Gerar e baixar relatórios TOTVS via TBC Web Services Reports",
    module: "integrations",
  },
  {
    resource: "ps_docs",
    action: "execute",
    name: "Gerar Documentação de Processo Seletivo",
    description: "Ler a estrutura de um processo seletivo (Token PS + ID PS) e gerar a documentação técnica",
    module: "integrations",
  },
  {
    resource: "sql_docs",
    action: "execute",
    name: "Documentar consultas SQL",
    description: "Analisar consultas SQL (anexo, colagem ou sentença cadastrada) com IA e gerar a documentação técnica",
    module: "integrations",
  },
  {
    resource: "ps_field_search",
    action: "execute",
    name: "Buscar Campos em Processos Seletivos",
    description:
      "Localizar onde um campo/componente é usado (etapa, passo, feedback, página, pop-up) num processo seletivo ou portal",
    module: "integrations",
  },
  {
    resource: "ps_compare",
    action: "execute",
    name: "Comparar Processos Seletivos",
    description:
      "Comparar a estrutura de dois processos seletivos (etapas, passos, componentes e campos) e gerar um checklist de ajustes",
    module: "integrations",
  },
  {
    resource: "ps_log_analysis",
    action: "execute",
    name: "Análise de Logs do Portal",
    description:
      "Buscar e analisar os logs de integração de um portal Rubeus (erros e informações), com detalhes e exportação",
    module: "integrations",
  },
  {
    resource: "rubeus_routine",
    action: "read",
    name: "Visualizar Rotina de Erros Rubeus",
    description: "Ver a configuração e o histórico da busca diária de erros na Rubeus",
    module: "integrations",
  },
  {
    resource: "rubeus_routine",
    action: "update",
    name: "Configurar Rotina de Erros Rubeus",
    description: "Ligar, desligar, definir horário, limites e quais clientes participam da busca diária",
    module: "integrations",
  },
  {
    resource: "rubeus_routine",
    action: "execute",
    name: "Executar Rotina de Erros Rubeus",
    description: "Rodar a busca de erros na hora, para um cliente ou para todos",
    module: "integrations",
  },
  {
    resource: "ps_ficha_test",
    action: "execute",
    name: "Testar Configuração de Processo Seletivo",
    description:
      "Executar bateria de testes automáticos na ficha de um processo seletivo (Token PS + ID PS + link da página)",
    module: "integrations",
  },
  ...crud("agenda", "Agenda", "agenda"),
  {
    resource: "google_agenda_settings",
    action: "manage",
    name: "Configurar Google Agenda",
    description: "Cadastrar o cliente OAuth e os domínios permitidos da integração com o Google Agenda",
    module: "settings",
  },
  {
    resource: "dashboard",
    action: "view",
    name: "Visualizar Dashboard",
    description: "Visualizar dashboard",
    module: "dashboard",
  },
  {
    resource: "totvs_rm_settings",
    action: "manage",
    name: "Configurar TOTVS RM (SOAP/TBC)",
    description: "Ver e alterar a aba TOTVS RM em Configurações (tempo limite da integração)",
    module: "settings",
  },
  {
    resource: "rubeus_settings",
    action: "manage",
    name: "Configurar Rubeus",
    description: "Ver e alterar a aba Rubeus em Configurações (tempo limite da integração)",
    module: "settings",
  },
  {
    resource: "cielo_settings",
    action: "manage",
    name: "Configurar Cielo",
    description: "Ver e alterar a aba Cielo em Configurações (tempo limite da integração)",
    module: "settings",
  },
  {
    resource: "tpi_settings",
    action: "manage",
    name: "Configurar TPI TOTVS",
    description: "Ver e alterar a aba TPI TOTVS em Configurações (tempo limite da integração)",
    module: "settings",
  },
  {
    resource: "sheets_settings",
    action: "manage",
    name: "Configurar Google Sheets",
    description: "Ver e alterar a aba Google Sheets em Configurações (tempo limite da integração)",
    module: "settings",
  },
  {
    resource: "storage_settings",
    action: "manage",
    name: "Configurar Armazenamento",
    description: "Ver e alterar a aba Armazenamento em Configurações (tempo limite da integração)",
    module: "settings",
  },
  {
    resource: "settings",
    action: "manage",
    name: "Configurar Textos legais",
    description: "Ver e alterar a aba Textos legais em Configurações",
    module: "settings",
  },
  {
    resource: "notifications",
    action: "read",
    name: "Visualizar Notificações",
    description: "Visualizar próprias notificações",
    module: "notifications",
  },
  {
    resource: "reports",
    action: "read",
    name: "Visualizar Relatórios",
    description: "Visualizar e exportar relatórios",
    module: "demands",
  },
  {
    resource: "deletion_logs",
    action: "read",
    name: "Visualizar Logs de Exclusão",
    description: "Visualizar registros que não puderam ser excluídos por estarem vinculados a outros cadastros",
    module: "settings",
  },
  {
    resource: "activity_logs",
    action: "read",
    name: "Visualizar Rastreamento de Atividades",
    description: "Visualizar log unificado de CRUD, SOAP, e-mails e integrações externas",
    module: "settings",
  },
  {
    resource: "security_settings",
    action: "manage",
    name: "Configurar Segurança",
    description: "Editar o custo do hash de senha, o limite de tentativas de login e o tamanho mínimo de senha",
    module: "settings",
  },
]

Object.assign(resourceLabels, {
  backups: "Backups",
  soap: "SOAP",
  integrations: "Integrações Externas",
  tbc_reports: "Relatórios TBC",
  ps_docs: "Gerar documentação",
  ps_ficha_test: "Testes automatizados",
  ps_field_search: "Buscar elementos",
  ps_log_analysis: "Análise de logs",
  rubeus_routine: "Rotina de erros Rubeus",
  ps_compare: "Comparar processos",
  sql_docs: "Documentar consultas",
  soap_favorites: "Favoritos SOAP",
  soap_templates: "Templates SOAP",
  soap_endpoints: "Endpoints SOAP",
  tbc_permissions: "Permissões do TBC",
  tbc_checklist: "Checklist do TBC",
  ps_logic_docs: "Trilhas de lógica",
  tpi: "TPI TOTVS",
  tpc: "TPC TOTVS",
  integrator_logs: "Logs do Integrador",
  cielo: "Cielo",
  ai_settings: "Assistente IA",
  email_settings: "E-mail (SMTP)",
  google_agenda_settings: "Google Agenda",
  dashboard: "Dashboard",
  client_dashboard: "Dashboard do Cliente",
  settings: "Textos legais",
  totvs_rm_settings: "TOTVS RM (SOAP/TBC)",
  rubeus_settings: "Rubeus",
  cielo_settings: "Cielo",
  tpi_settings: "TPI TOTVS",
  sheets_settings: "Google Sheets",
  storage_settings: "Armazenamento",
  notifications: "Notificações",
  reports: "Relatórios",
  deletion_logs: "Logs de Exclusão",
  activity_logs: "Rastreamento de Atividades",
  rubeus_crm: "CRM Rubeus",
  security_settings: "Segurança",
  client_requests: "Solicitações de Clientes",
  workload: "Capacidade",
  webhooks: "Webhooks",
  sql_assistant: "SQL com IA",
  form_monitors: "Monitor de fichas",
  privacy: "Privacidade (LGPD)",
})

export const RESOURCE_LABELS: Record<string, string> = resourceLabels

function toKey(p: Pick<PermissionDef, "resource" | "action">): string {
  return `${p.resource}:${p.action}`
}

/** Name of the system `Role` behind each user profile (`users.role`). Permissions are only ever read
 *  from `user_roles`, so every user needs the link to its profile's role. */
export const SYSTEM_ROLE_NAMES = { ADMIN: "admin", MANAGER: "manager", USER: "user" } as const

export const DEFAULT_ROLE_PERMISSIONS: Record<"ADMIN" | "MANAGER" | "USER", string[]> = {
  ADMIN: PERMISSIONS.map(toKey),
  MANAGER: PERMISSIONS.filter((p) =>
    [
      "clients",
      "tbcs",
      "filters",
      "backups",
      "sentence_categories",
      "sentences",
      "sistemas",
      "totvs_dictionary",
      "totvs_table_links",
      "data_source_categories",
      "data_sources",
    ].includes(p.resource)
      ? p.action !== "delete"
      : ["dataservers", "processes"].includes(p.resource)
        ? p.action === "read"
        : p.resource === "soap" && p.action === "write"
          ? false
          : [
              "soap",
              "integrations",
              "tbc_reports",
              "ps_docs",
              "ps_ficha_test",
              "ps_field_search",
              "ps_log_analysis",
              "ps_compare",
              "sql_docs",
              "soap_favorites",
              "soap_templates",
              "tbc_permissions",
              "tbc_checklist",
              "ps_logic_docs",
              "tpi",
              "tpc",
              "integrator_logs",
              "cielo",
              "ai_settings",
              "ai_assistants",
              "email_settings",
              "dashboard",
              "client_dashboard",
              "rubeus_routine",
              "notifications",
              "reports",
              "deletion_logs",
              "activity_logs",
              "agenda",
            ].includes(p.resource)
          ? true
          : [
                "analysts",
                "contracts",
                "expenses",
                "branches",
                "requesters",
                "departments",
                "demand_types",
                "tags",
                "demands",
                "mapeador_projetos",
                "mapeador_temas",
                "message_templates",
                "report_schedules",
                "sheet_syncs",
                "share_links",
                "client_requests",
                "workload",
                "rubeus_credentials",
                "projects",
                "project_tasks",
                "project_custom_fields",
              ].includes(p.resource)
            ? p.action !== "delete"
            : false
  ).map(toKey),
  USER: PERMISSIONS.filter(
    (p) =>
      // Share links, saved Rubeus accounts and the daily routine are managed by the team, not listed to every user.
      (p.action === "read" &&
        ![
          "share_links",
          "rubeus_credentials",
          "rubeus_crm_channels",
          "rubeus_routine",
          "integrator_logs",
          "ai_assistants",
        ].includes(p.resource)) ||
      (p.resource === "soap" && (p.action === "execute" || p.action === "history")) ||
      (p.resource === "dashboard" && p.action === "view") ||
      (p.resource === "notifications" && p.action === "read") ||
      (p.resource === "demands" && p.action !== "delete") ||
      (p.resource === "project_tasks" && p.action !== "delete") ||
      // Their own Google calendar: what they may do is decided by Google.
      p.resource === "agenda"
  ).map(toKey),
}
