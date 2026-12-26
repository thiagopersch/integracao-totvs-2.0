/**
 * Human labels for Prisma model names, reused both for "who is blocking this
 * delete" messages (referencing model) and for the entity column on the
 * centralized deletion-error log (target model).
 *
 * Client-safe: no server-only imports (contrast with lib/entity-relations.ts,
 * which pulls in prisma/pg and cannot be imported from Client Components).
 */
export const ENTITY_LABELS: Record<string, string> = {
  ClientContact: "Contato",
  ClientDocument: "Documento do cliente",
  Dataserver: "Dataservers",
  Process: "Processos",
  Client: "Clientes",
  Branch: "Filiais",
  DepartmentBranch: "Setores",
  RequesterBranch: "Solicitantes",
  ClientShareLink: "Links compartilhados",
  ClientShareLinkAccess: "Acessos a links compartilhados",
  RubeusCredential: "Contas Rubeus",
  CalendarEvent: "Eventos da agenda",
  CalendarEventLink: "Reuniões ligadas a clientes",
  GoogleCalendarSettings: "Google Agenda",
  GoogleCalendarConnection: "Conexões do Google Agenda",
  Tbc: "TBCs",
  Filter: "Filtros para backup",
  Backup: "Backups",
  BackupRun: "Execuções de Backup",
  SentenceCategory: "Categorias de Sentença",
  AiInstruction: "Instruções da IA",
  LegalDocument: "Textos legais",
  Sentence: "Sentenças",
  DataSourceCategory: "Categorias de Fonte de dados",
  DataSource: "Fontes de dados",
  DataSourcePage: "Páginas de Fonte de dados",
  DataSourceDocument: "Documentos de Fonte de dados",
  DataSourceImage: "Imagens de Fonte de dados",
  TotvsSystem: "Sistemas TOTVS",
  User: "Usuários",
  Role: "Papéis",
  Analyst: "Analistas",
  ClientContract: "Contratos",
  ContractExtraHours: "Horas extras de contrato",
  ContractAnalyst: "Contratos",
  Requester: "Solicitantes",
  Department: "Setores",
  DemandType: "Tipos de Demanda",
  Demand: "Demandas",
  Tag: "Tags",
  MessageTemplate: "Templates de Mensagem",
  DemandTag: "Tags de Demanda",
  DemandAnalyst: "Demandas",
  DemandRequester: "Demandas",
  DemandDepartment: "Demandas",
  DemandDemandType: "Demandas",
  DepartmentRequester: "Setores",
  DepartmentClient: "Setores",
  Comment: "Comentários",
  Attachment: "Anexos",
  Notification: "Notificações",
  SoapLog: "Logs SOAP",
  SoapTemplate: "Templates SOAP",
  SoapFavorite: "Favoritos SOAP",
  AuditLog: "Logs de Auditoria",
  BackgroundJob: "Tarefas em segundo plano",
  IntegrationSettings: "Configurações de Integrações",
  EmailSettings: "Configurações de E-mail",
  AiSettings: "Configurações de IA",
  DemandReportSchedule: "Regras de Envio de Relatório",
  MapeadorProjeto: "Projetos Mapeados",
  MapeadorEtapa: "Etapas Mapeadas",
  MapeadorTema: "Temas do Mapeador",
  TbcChecklist: "Checklists do TBC",
  TbcChecklistDataserver: "Data Servers do Checklist",
  Project: "Projetos",
  ProjectMember: "Membros de Projeto",
  ProjectTask: "Tarefas de Projeto",
  ProjectTaskDependency: "Dependências de Tarefa",
  ProjectTimeEntry: "Apontamentos de Horas",
  ProjectTaskComment: "Comentários de Tarefa",
  ProjectTaskChecklistItem: "Checklist de Tarefa",
  ProjectTaskTag: "Tags de Tarefa",
  ProjectRisk: "Riscos de Projeto",
  CustomFieldDefinition: "Propriedades",
  ProjectTaskDueAlert: "Alertas de Prazo",
  Expense: "Despesas",
  UserOrganization: "Vínculo com a organização",
  SecuritySettings: "Segurança > Recuperação de conta",
};

export interface BlockingReference {
  model: string;
  label: string;
  field: string;
  count: number;
}

export function formatBlockingReferences(refs: BlockingReference[]): string {
  return refs.map((r) => `${r.label} (${r.count})`).join(", ");
}
