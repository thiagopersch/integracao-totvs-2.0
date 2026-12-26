/** Mirrors the Prisma enums (kept as plain unions so this file is safe for client components). */
export type MessageChannel = "EMAIL" | "WHATSAPP";
export type MessageTemplateEvent =
  | "CONTRACT_USAGE"
  | "BACKUP_FAILED"
  | "SOAP_FAILED"
  | "GENERAL"
  | "DEMAND_REPORT"
  | "BACKUP_SUCCEEDED"
  | "LOGIN_SUSPICIOUS"
  | "INTEGRATION_TEST_FAILED"
  | "SHEET_SYNC_FAILED"
  | "RUBEUS_SYNC_FAILED"
  | "RUBEUS_ERRORS_SPIKE"
  | "TASK_ASSIGNED"
  | "TASK_DUE_SOON"
  | "TASK_OVERDUE"
  | "TASK_DUE_DIGEST"
  | "TASK_HOURS_EXCEEDED"
  | "RISKS_DETECTED"
  | "PASSWORD_RESET"
  | "PASSWORD_CHANGED";

export type MessageTemplateScope = "PER_CLIENT" | "ALL_CLIENTS";

export const MESSAGE_SCOPE_LABELS: Record<MessageTemplateScope, string> = {
  PER_CLIENT: "Por cliente",
  ALL_CLIENTS: "Todos os clientes",
};

export const MESSAGE_SCOPE_DESCRIPTIONS: Record<MessageTemplateScope, string> = {
  PER_CLIENT: "Um e-mail para cada cliente, só com os dados dele.",
  ALL_CLIENTS:
    "Um único e-mail com todos os clientes da regra de envio: os contêineres marcados com \"Repetir para cada cliente\" aparecem uma vez por cliente, um abaixo do outro.",
};

/** Events whose templates can be ALL_CLIENTS (sent by the report schedules). */
export const ALL_CLIENTS_EVENTS: MessageTemplateEvent[] = ["DEMAND_REPORT", "CONTRACT_USAGE"];

export function supportsAllClients(event: MessageTemplateEvent): boolean {
  return ALL_CLIENTS_EVENTS.includes(event);
}

/** E-mails em cópia (CC) só fazem sentido onde o destinatário é externo: consumo de horas e relatório de demandas. */
export function supportsCc(event: MessageTemplateEvent, channel: MessageChannel = "EMAIL"): boolean {
  return channel === "EMAIL" && (event === "CONTRACT_USAGE" || event === "DEMAND_REPORT");
}

/** Consumo de horas por cliente (e-mail): o template escolhe em quais % do contrato o cliente é avisado. */
export function supportsUsageThresholds(event: MessageTemplateEvent, scope: MessageTemplateScope, channel: MessageChannel = "EMAIL"): boolean {
  return channel === "EMAIL" && event === "CONTRACT_USAGE" && scope === "PER_CLIENT";
}

/** Quick picks for the thresholds field (any other integer percentage can be typed). */
export const USAGE_THRESHOLD_PRESETS = [50, 70, 80, 85, 90, 95, 100] as const;

export const MESSAGE_CHANNEL_LABELS: Record<MessageChannel, string> = {
  EMAIL: "E-mail",
  WHATSAPP: "WhatsApp",
};

export const MESSAGE_CHANNEL_COLORS: Record<MessageChannel, string> = {
  EMAIL: "#3b82f6",
  WHATSAPP: "#22c55e",
};

export const MESSAGE_EVENT_LABELS: Record<MessageTemplateEvent, string> = {
  CONTRACT_USAGE: "Consumo de horas do contrato",
  BACKUP_FAILED: "Falha de backup",
  SOAP_FAILED: "Falha na chamada SOAP",
  GENERAL: "Geral / Automação",
  PASSWORD_RESET: "Link para redefinir a senha",
  PASSWORD_CHANGED: "Aviso de senha alterada",
  DEMAND_REPORT: "Relatório de demandas do período",
  BACKUP_SUCCEEDED: "Backup concluído",
  LOGIN_SUSPICIOUS: "Tentativas de login suspeitas",
  INTEGRATION_TEST_FAILED: "Falha no teste de integração",
  SHEET_SYNC_FAILED: "Falha na atualização de planilha",
  RUBEUS_SYNC_FAILED: "Falha na rotina Rubeus",
  RUBEUS_ERRORS_SPIKE: "Pico de erros na Rubeus",
  TASK_ASSIGNED: "Tarefa atribuída",
  TASK_DUE_SOON: "Prazo de tarefa próximo",
  TASK_OVERDUE: "Tarefa atrasada",
  TASK_DUE_DIGEST: "Resumo de prazos de tarefas",
  TASK_HOURS_EXCEEDED: "Horas da tarefa excedidas",
  RISKS_DETECTED: "Riscos automáticos detectados",
};

export const MESSAGE_EVENT_DESCRIPTIONS: Record<MessageTemplateEvent, string> = {
  PASSWORD_RESET:
    "E-mail de \"Esqueci minha senha\". Só é usado quando vinculado em Gerais > Segurança > Recuperação de conta. Inclua {{link}}.",
  PASSWORD_CHANGED: "Aviso de que a senha foi alterada pelo link. Só é usado quando vinculado em Gerais > Segurança > Recuperação de conta.",
  CONTRACT_USAGE:
    "Enviado ao cliente quando o consumo do mês atinge as porcentagens definidas no template (uma vez por porcentagem a cada mês). Sem porcentagens, vale o aviso a partir de 80% (a cada nova demanda). Também usado no reenvio manual pela tabela de contratos.",
  BACKUP_FAILED: "E-mail das notificações de falha de backup (para usuários com e-mail ativado no perfil).",
  SOAP_FAILED: "E-mail das notificações de falha em chamadas SOAP (para usuários com e-mail ativado no perfil).",
  GENERAL: "Usado nos demais e-mails de notificação do sistema, com {{title}} e {{message}}.",
  DEMAND_REPORT:
    "Enviado pelas regras de envio de relatório (Integrações > Envio de relatórios): um e-mail por cliente com demandas no período, com a planilha XLSX anexada.",
  BACKUP_SUCCEEDED: "E-mail das notificações de backup concluído (para usuários com e-mail ativado no perfil). Sem template próprio, usa o template Geral.",
  LOGIN_SUSPICIOUS: "E-mail do alerta de várias tentativas de login que falharam para o mesmo usuário. Sem template próprio, usa o template Geral.",
  INTEGRATION_TEST_FAILED: "E-mail quando o teste de conexão de uma integração (API) falha. Sem template próprio, usa o template Geral.",
  SHEET_SYNC_FAILED: "E-mail quando a atualização de uma planilha Google falha. Sem template próprio, usa o template Geral.",
  RUBEUS_SYNC_FAILED: "E-mail quando a rotina diária de busca de erros na Rubeus falha ou é interrompida. Sem template próprio, usa o template Geral.",
  RUBEUS_ERRORS_SPIKE: "E-mail quando um cliente tem um pico de erros na Rubeus acima da média. Sem template próprio, usa o template Geral.",
  TASK_ASSIGNED: "E-mail para quem recebe uma tarefa de projeto. Sem template próprio, usa o template Geral.",
  TASK_DUE_SOON: "E-mail quando o prazo de uma tarefa está próximo. Sem template próprio, usa o template Geral.",
  TASK_OVERDUE: "E-mail quando uma tarefa passa do prazo. Sem template próprio, usa o template Geral.",
  TASK_DUE_DIGEST: "Resumo diário com as tarefas atrasadas e as de prazo próximo de cada pessoa. Sem template próprio, usa o template Geral.",
  TASK_HOURS_EXCEEDED: "E-mail quando as horas apontadas passam da estimativa da tarefa. Sem template próprio, usa o template Geral.",
  RISKS_DETECTED: "Notificação de novos riscos detectados automaticamente em um projeto. Sem template próprio, usa o template Geral.",
};

/** Grouped options for the event select (same visual as the reference: section headers). */
export const MESSAGE_EVENT_GROUPS: { label: string; events: MessageTemplateEvent[] }[] = [
  { label: "Contratos", events: ["CONTRACT_USAGE"] },
  { label: "Relatórios", events: ["DEMAND_REPORT"] },
  { label: "Falhas", events: ["BACKUP_FAILED", "SOAP_FAILED", "INTEGRATION_TEST_FAILED", "SHEET_SYNC_FAILED", "RUBEUS_SYNC_FAILED"] },
  { label: "Monitoramento", events: ["BACKUP_SUCCEEDED", "RUBEUS_ERRORS_SPIKE", "LOGIN_SUSPICIOUS"] },
  {
    label: "Projetos",
    events: ["TASK_ASSIGNED", "TASK_DUE_SOON", "TASK_OVERDUE", "TASK_DUE_DIGEST", "TASK_HOURS_EXCEEDED", "RISKS_DETECTED"],
  },
  { label: "Conta", events: ["PASSWORD_RESET", "PASSWORD_CHANGED"] },
  { label: "Outros", events: ["GENERAL"] },
];

export const MESSAGE_CHANNELS: MessageChannel[] = ["EMAIL", "WHATSAPP"];
export const MESSAGE_EVENTS = MESSAGE_EVENT_GROUPS.flatMap((g) => g.events) as [MessageTemplateEvent, ...MessageTemplateEvent[]];

/** Account e-mails: they carry (or follow) a password link, so only who manages security may write them. */
export function isAccountEvent(event: MessageTemplateEvent): boolean {
  return event === "PASSWORD_RESET" || event === "PASSWORD_CHANGED";
}

/** Notification type (lib/notification-types.ts) → template event used for its email. */
export function eventForNotificationType(type: string): MessageTemplateEvent {
  switch (type) {
    case "backup.run.failed":
      return "BACKUP_FAILED";
    case "backup.run.succeeded":
      return "BACKUP_SUCCEEDED";
    case "soap.call.failed":
      return "SOAP_FAILED";
    case "auth.login.suspicious":
      return "LOGIN_SUSPICIOUS";
    case "integrations.test.failed":
      return "INTEGRATION_TEST_FAILED";
    case "integrations.sheet_sync.failed":
      return "SHEET_SYNC_FAILED";
    case "rubeus.sync.failed":
      return "RUBEUS_SYNC_FAILED";
    case "rubeus.errors.spike":
      return "RUBEUS_ERRORS_SPIKE";
    case "projects.task.assigned":
      return "TASK_ASSIGNED";
    case "projects.task.due_soon":
      return "TASK_DUE_SOON";
    case "projects.task.overdue":
      return "TASK_OVERDUE";
    case "projects.task.due_digest":
      return "TASK_DUE_DIGEST";
    case "projects.task.hours_exceeded":
      return "TASK_HOURS_EXCEEDED";
    case "projects.risk.detected":
      return "RISKS_DETECTED";
    // contracts.usage.threshold also lands here: its client-facing email (CONTRACT_USAGE) is sent by
    // contract-usage.service — the copy users get via their notification preference is a generic one.
    default:
      return "GENERAL";
  }
}
