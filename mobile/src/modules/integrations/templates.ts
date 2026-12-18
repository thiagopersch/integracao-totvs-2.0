/** Labels of lib/message-templates/events (web). */
export const CHANNELS = [
  { id: "EMAIL", name: "E-mail" },
  { id: "WHATSAPP", name: "WhatsApp" },
]
export const EVENTS = [
  { id: "CONTRACT_USAGE", name: "Consumo de horas do contrato" },
  { id: "DEMAND_REPORT", name: "Relatório de demandas do período" },
  { id: "BACKUP_FAILED", name: "Falha de backup" },
  { id: "SOAP_FAILED", name: "Falha na chamada SOAP" },
  { id: "GENERAL", name: "Geral / Automação" },
  { id: "BACKUP_SUCCEEDED", name: "Backup concluído" },
  { id: "LOGIN_SUSPICIOUS", name: "Tentativas de login suspeitas" },
  { id: "INTEGRATION_TEST_FAILED", name: "Falha no teste de integração" },
  { id: "SHEET_SYNC_FAILED", name: "Falha na atualização de planilha" },
  { id: "RUBEUS_SYNC_FAILED", name: "Falha na rotina Rubeus" },
  { id: "RUBEUS_ERRORS_SPIKE", name: "Pico de erros na Rubeus" },
  { id: "TASK_ASSIGNED", name: "Tarefa atribuída" },
  { id: "TASK_DUE_SOON", name: "Prazo de tarefa próximo" },
  { id: "TASK_OVERDUE", name: "Tarefa atrasada" },
  { id: "TASK_DUE_DIGEST", name: "Resumo de prazos de tarefas" },
  { id: "TASK_HOURS_EXCEEDED", name: "Horas da tarefa excedidas" },
  { id: "RISKS_DETECTED", name: "Riscos automáticos detectados" },
]
export const SCOPES = [
  { id: "PER_CLIENT", name: "Por cliente" },
  { id: "ALL_CLIENTS", name: "Todos os clientes" },
]
