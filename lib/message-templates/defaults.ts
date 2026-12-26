import { cloneWithNewIds } from "./block-tree-utils";
import type { BlockTree } from "./block-types";
import type { MessageTemplateEvent, MessageTemplateScope } from "./events";

/**
 * Built-in templates per event: the fallback used when an organization has no active template for
 * an event, and the starting point offered by "Novo template".
 */
interface DefaultTemplate {
  subject: string;
  content: BlockTree;
  whatsapp: string;
}

const text = (id: string, html: string) => ({ id, name: id, type: "text" as const, props: { html } });

type NoticeEvent = Exclude<MessageTemplateEvent, "CONTRACT_USAGE" | "BACKUP_FAILED" | "SOAP_FAILED" | "DEMAND_REPORT" | "GENERAL" | "PASSWORD_RESET" | "PASSWORD_CHANGED">;

const NOTICE_TONES = {
  info: { bg: "#eff6ff", border: "#bfdbfe", button: "#2563eb" },
  success: { bg: "#f0fdf4", border: "#bbf7d0", button: "#16a34a" },
  warning: { bg: "#fffbeb", border: "#fde68a", button: "#d97706" },
  danger: { bg: "#fef2f2", border: "#fecaca", button: "#dc2626" },
} as const;

/** Built-in e-mail of a system notification: heading, the notification text in a tinted box, a details table and a button to the related screen. */
function notice(o: {
  subject: string;
  heading: string;
  tone: keyof typeof NOTICE_TONES;
  rows: [string, string][];
  whatsapp: string;
}): DefaultTemplate {
  const tone = NOTICE_TONES[o.tone];
  return {
    subject: o.subject,
    content: [
      text("text1", `<h2>${o.heading}</h2><p>Olá, <strong>{{recipientName}}</strong>.</p>`),
      {
        id: "container1",
        name: "container1",
        type: "container" as const,
        props: {
          marginY: 8,
          marginX: 0,
          paddingY: 12,
          paddingX: 16,
          backgroundColor: tone.bg,
          borderColor: tone.border,
          borderRadius: 6,
        },
        children: [text("text2", "<p>{{message}}</p>")] as never,
      },
      ...(o.rows.length
        ? [{ id: "table1", name: "table1", type: "table" as const, props: { hasHeader: false, cells: o.rows.map(([k, v]) => [k, v]) } }]
        : []),
      {
        id: "button1",
        name: "button1",
        type: "button" as const,
        props: {
          label: "Abrir no sistema",
          href: "{{notificationLink}}",
          linkType: "url" as const,
          bgColor: tone.button,
          textColor: "#ffffff",
          radius: 6,
          paddingY: 10,
          paddingX: 20,
          align: "left" as const,
        },
      },
      { id: "divider1", name: "divider1", type: "divider", props: { color: "#e2e8f0", thickness: 1, marginY: 16 } },
      text("text3", '<p style="color:#6b7280;font-size:13px">Você recebeu este e-mail porque as notificações por e-mail estão ativadas no seu perfil.</p>'),
    ],
    whatsapp: o.whatsapp,
  };
}

const PROJECT_ROWS: [string, string][] = [["Projeto", "{{projectCode}} — {{projectName}}"]];
const TASK_ROWS: [string, string][] = [...PROJECT_ROWS, ["Tarefa", "{{taskCode}} {{taskTitle}}"], ["Prazo", "{{dueDate}}"]];

/** One built-in default per notification type (each notification type has its own event). */
const NOTICE_DEFAULTS: Record<NoticeEvent, DefaultTemplate> = {
  BACKUP_SUCCEEDED: notice({
    subject: "Backup concluído — {{filterLabel}}",
    heading: "Backup concluído",
    tone: "success",
    rows: [["Cliente", "{{clientName}}"], ["TBC", "{{tbcName}}"], ["Filtro para backup", "{{filterLabel}}"]],
    whatsapp: "*Backup concluído*\n{{message}}\n\nTBC: {{tbcName}}",
  }),
  LOGIN_SUSPICIOUS: notice({
    subject: "Alerta de segurança — tentativas de login suspeitas",
    heading: "Tentativas de login suspeitas",
    tone: "danger",
    rows: [["Usuário", "{{loginEmail}}"], ["Tentativas", "{{loginAttempts}}"], ["Verificado em", "{{currentDateTime}}"]],
    whatsapp: "*Tentativas de login suspeitas*\n{{message}}",
  }),
  INTEGRATION_TEST_FAILED: notice({
    subject: "Falha ao testar integração — {{integration}}",
    heading: "Falha no teste de integração",
    tone: "danger",
    rows: [["Integração", "{{integration}}"], ["Tipo de erro", "{{errorKind}}"], ["Erro", "{{errorMessage}}"]],
    whatsapp: "*Falha no teste de integração*\n{{message}}\n\nErro: {{errorMessage}}",
  }),
  SHEET_SYNC_FAILED: notice({
    subject: "Falha ao atualizar planilha — {{clientName}}",
    heading: "Falha na atualização de planilha",
    tone: "danger",
    rows: [["Cliente", "{{clientName}}"], ["Origem", "{{sourceLabel}}"], ["Tipo de erro", "{{errorKind}}"], ["Erro", "{{errorMessage}}"]],
    whatsapp: "*Falha na atualização de planilha*\n{{message}}",
  }),
  RUBEUS_SYNC_FAILED: notice({
    subject: "Rotina Rubeus com falha — {{clientName}}",
    heading: "Falha na rotina Rubeus",
    tone: "danger",
    rows: [["Cliente(s)", "{{clientName}}"], ["Tipo de erro", "{{errorKind}}"], ["Erro", "{{errorMessage}}"]],
    whatsapp: "*Falha na rotina Rubeus*\n{{message}}",
  }),
  RUBEUS_ERRORS_SPIKE: notice({
    subject: "Pico de erros na Rubeus — {{clientName}}",
    heading: "Pico de erros na Rubeus",
    tone: "warning",
    rows: [["Cliente", "{{clientName}}"], ["Ocorrência", "{{errorMessage}}"]],
    whatsapp: "*Pico de erros na Rubeus*\n{{message}}",
  }),
  TASK_ASSIGNED: notice({
    subject: "Nova tarefa: {{taskCode}} {{taskTitle}}",
    heading: "Você recebeu uma nova tarefa",
    tone: "info",
    rows: TASK_ROWS,
    whatsapp: "*Nova tarefa*\n{{taskCode}} {{taskTitle}}\nPrazo: {{dueDate}}",
  }),
  TASK_DUE_SOON: notice({
    subject: "Prazo próximo: {{taskCode}} {{taskTitle}}",
    heading: "Prazo de tarefa próximo",
    tone: "warning",
    rows: TASK_ROWS,
    whatsapp: "*Prazo próximo*\n{{taskCode}} {{taskTitle}}\nPrazo: {{dueDate}}",
  }),
  TASK_OVERDUE: notice({
    subject: "Tarefa atrasada: {{taskCode}} {{taskTitle}}",
    heading: "Tarefa atrasada",
    tone: "danger",
    rows: TASK_ROWS,
    whatsapp: "*Tarefa atrasada*\n{{taskCode}} {{taskTitle}}\nPrazo: {{dueDate}}",
  }),
  TASK_DUE_DIGEST: notice({
    subject: "{{title}}",
    heading: "Resumo de prazos de tarefas",
    tone: "warning",
    rows: [],
    whatsapp: "*Resumo de prazos*\n{{message}}",
  }),
  TASK_HOURS_EXCEEDED: notice({
    subject: "Horas excedidas: {{taskCode}} {{taskTitle}}",
    heading: "Horas da tarefa excedidas",
    tone: "warning",
    rows: [...PROJECT_ROWS, ["Tarefa", "{{taskCode}} {{taskTitle}}"], ["Horas apontadas", "{{loggedHours}}"], ["Horas estimadas", "{{estimateHours}}"]],
    whatsapp: "*Horas excedidas*\n{{taskCode}} {{taskTitle}}\nApontadas: {{loggedHours}} de {{estimateHours}}",
  }),
  RISKS_DETECTED: notice({
    subject: "[{{projectCode}}] Novos riscos detectados no projeto {{projectName}}",
    heading: "Riscos automáticos detectados",
    tone: "warning",
    rows: PROJECT_ROWS,
    whatsapp: "*Riscos detectados*\n{{message}}",
  }),
};

const DEFAULTS: Record<MessageTemplateEvent, DefaultTemplate> = {
  ...NOTICE_DEFAULTS,
  CONTRACT_USAGE: {
    subject: "[Atenção] Contrato {{clientName}} — consumo de {{usagePercent}} das horas de {{periodLabel}}",
    content: [
      text("text1", "<h2>Consumo de horas do contrato</h2><p>Olá, <strong>{{recipientName}}</strong>.</p>"),
      text(
        "text2",
        "<p>Informamos que o consumo de horas do contrato de <strong>{{clientName}}</strong> referente a <strong>{{periodLabel}}</strong> está em <strong>{{usagePercent}} de 100%</strong> das horas contratadas no mês.</p>"
      ),
      {
        id: "table1",
        name: "table1",
        type: "table",
        props: {
          hasHeader: true,
          cells: [
            ["Resumo do mês", "Horas"],
            ["Horas contratadas", "{{contractedHours}}"],
            ["Horas do contrato + extras do mês", "{{baseHours}} + {{extraHours}}"],
            ["Horas utilizadas", "{{usedHours}}"],
            ["Saldo restante", "{{remainingHours}}"],
            ["Horas excedentes", "{{exceededHours}}"],
            ["Consumo", "{{usagePercent}}"],
          ],
        },
      },
      {
        id: "container1",
        name: "container1",
        type: "container",
        props: {
          marginY: 8,
          marginX: 0,
          paddingY: 12,
          paddingX: 16,
          backgroundColor: "#fef2f2",
          borderColor: "#fecaca",
          borderRadius: 6,
          visibleIf: "isExceeded",
        },
        children: [
          text(
            "text3",
            "<p><strong>As horas contratadas do mês foram excedidas.</strong> As horas adicionais serão tratadas conforme o contrato.</p>"
          ),
        ],
      },
      { id: "divider1", name: "divider1", type: "divider", props: { color: "#e2e8f0", thickness: 1, marginY: 16 } },
      text("text4", '<p style="color:#6b7280;font-size:13px">Este é um aviso automático. Em caso de dúvidas, responda este e-mail.</p>'),
    ],
    whatsapp:
      "*Consumo de horas do contrato*\n\nOlá, {{recipientName}}!\nO contrato de *{{clientName}}* está em *{{usagePercent}} de 100%* das horas de {{periodLabel}}.\n\nContratadas: {{contractedHours}}\nUtilizadas: {{usedHours}}\nSaldo: {{remainingHours}}",
  },
  BACKUP_FAILED: {
    subject: "Falha no backup — {{filterLabel}}",
    content: [
      text("text1", "<h2>Falha no backup</h2><p>{{message}}</p>"),
      {
        id: "table1",
        name: "table1",
        type: "table",
        props: {
          hasHeader: false,
          cells: [
            ["Cliente", "{{clientName}}"],
            ["TBC", "{{tbcName}}"],
            ["Tipo de erro", "{{errorKind}}"],
            ["Erro", "{{errorMessage}}"],
          ],
        },
      },
      {
        id: "button1",
        name: "button1",
        type: "button",
        props: {
          label: "Abrir no sistema",
          href: "/notifications",
          linkType: "app",
          bgColor: "#16a34a",
          textColor: "#ffffff",
          radius: 6,
          paddingY: 10,
          paddingX: 20,
          align: "left",
        },
      },
    ],
    whatsapp: "*Falha no backup*\n{{message}}\n\nTBC: {{tbcName}}\nErro: {{errorMessage}}",
  },
  SOAP_FAILED: {
    subject: "Falha na chamada SOAP — {{method}}",
    content: [
      text("text1", "<h2>Falha na chamada SOAP</h2><p>{{message}}</p>"),
      {
        id: "table1",
        name: "table1",
        type: "table",
        props: {
          hasHeader: false,
          cells: [
            ["Cliente", "{{clientName}}"],
            ["Origem", "{{sourceLabel}}"],
            ["Método", "{{method}} ({{wsName}})"],
            ["Tipo de erro", "{{errorKind}}"],
            ["Erro", "{{errorMessage}}"],
          ],
        },
      },
    ],
    whatsapp: "*Falha na chamada SOAP*\n{{message}}\n\nMétodo: {{method}}\nErro: {{errorMessage}}",
  },
  DEMAND_REPORT: {
    subject: "Relatório de demandas — {{clientName}} — {{periodLabel}}",
    content: [
      text(
        "text1",
        "<h2>Relatório de demandas</h2><p>Olá,</p><p>Segue em anexo a planilha com as demandas atendidas para <strong>{{clientName}}</strong> referentes a <strong>{{periodLabel}}</strong> ({{periodStart}} a {{periodEnd}}).</p>"
      ),
      {
        id: "table1",
        name: "table1",
        type: "table",
        props: {
          hasHeader: true,
          cells: [
            ["Resumo do período", ""],
            ["Demandas lançadas", "{{demandsCount}}"],
            ["Horas executadas", "{{totalHours}}"],
            ["Analistas", "{{analystsNames}}"],
          ],
        },
      },
      { id: "divider1", name: "divider1", type: "divider", props: { color: "#e2e8f0", thickness: 1, marginY: 16 } },
      text("text2", '<p style="color:#6b7280;font-size:13px">Este é um envio automático. Em caso de dúvidas, responda este e-mail.</p>'),
    ],
    whatsapp: "*Relatório de demandas*\n{{clientName}} — {{periodLabel}}\n\nDemandas: {{demandsCount}}\nHoras: {{totalHours}}",
  },
  PASSWORD_RESET: {
    subject: "Redefinição de senha",
    content: [
      text(
        "text1",
        "<h2>Redefinição de senha</h2><p>Olá, <strong>{{nome}}</strong>.</p><p>Recebemos um pedido para redefinir a sua senha. O link vale por {{minutos}} minuto(s) e só pode ser usado uma vez.</p>"
      ),
      {
        id: "button1",
        name: "button1",
        type: "button" as const,
        props: { label: "Redefinir senha", href: "{{link}}", bgColor: "#2563eb", textColor: "#ffffff", radius: 6, paddingY: 10, paddingX: 20, align: "left" as const },
      },
      text("text2", '<p style="color:#6b7280;font-size:13px">Se você não fez este pedido, ignore este e-mail: a sua senha continua a mesma.</p>'),
    ],
    whatsapp: "Redefina a sua senha: {{link}}",
  },
  PASSWORD_CHANGED: {
    subject: "Sua senha foi alterada",
    content: [
      text(
        "text1",
        "<h2>Sua senha foi alterada</h2><p>Olá, <strong>{{nome}}</strong>.</p><p>A senha da sua conta foi alterada em {{data}}. Se não foi você, avise o administrador do sistema imediatamente.</p>"
      ),
    ],
    whatsapp: "A sua senha foi alterada em {{data}}.",
  },
  GENERAL: {
    subject: "{{title}}",
    content: [text("text1", "<h2>{{title}}</h2><p>{{message}}</p>")],
    whatsapp: "*{{title}}*\n{{message}}",
  },
};

const repeatContainer = (id: string, children: BlockTree) => ({
  id,
  name: id,
  type: "container" as const,
  props: {
    marginY: 8,
    marginX: 0,
    paddingY: 4,
    paddingX: 0,
    backgroundColor: "transparent",
    repeatPerClient: true,
  },
  children: children as never,
});

/** ALL_CLIENTS versions: one email, with table rows / containers repeated per client. */
const ALL_CLIENTS_DEFAULTS: Partial<Record<MessageTemplateEvent, DefaultTemplate>> = {
  DEMAND_REPORT: {
    subject: "Relatório de demandas — todos os clientes — {{periodLabel}}",
    content: [
      text(
        "text1",
        "<h2>Relatório de demandas</h2><p>Olá,</p><p>Segue o resumo das demandas atendidas referentes a <strong>{{periodLabel}}</strong> ({{periodStart}} a {{periodEnd}}): <strong>{{clientsCount}}</strong> cliente(s), <strong>{{grandDemandsCount}}</strong> demanda(s) e <strong>{{grandTotalHours}}</strong> no total. A planilha em anexo traz uma aba de resumo e uma aba por cliente.</p>"
      ),
      // One table, one row per client (repeatRows) — contract figures are the month's allowance.
      {
        id: "table1",
        name: "table1",
        type: "table",
        props: {
          hasHeader: true,
          cells: [
            ["Cliente", "Executadas", "Programadas", "Contratadas", "Extras", "% usado"],
            [
              "{{clientName}}",
              "{{executedHours}}",
              "{{scheduledHours}}",
              "{{contractTotalHours}}",
              "{{contractExtraHours}}",
              "{{contractUsagePercent}}",
            ],
            [
              "Total",
              "{{grandExecutedHours}}",
              "{{grandScheduledHours}}",
              "{{grandContractTotalHours}}",
              "{{grandExtraHours}}",
              "{{grandUsagePercent}}",
            ],
          ],
          repeatRows: [1],
        },
      },
      repeatContainer("container1", [
        text("text2", "<p><strong>{{clientName}}</strong>: {{demandsCount}} demanda(s) — analistas: {{analystsNames}}</p>"),
      ]),
      { id: "divider1", name: "divider1", type: "divider", props: { color: "#e2e8f0", thickness: 1, marginY: 16 } },
      text("text3", '<p style="color:#6b7280;font-size:13px">Este é um envio automático. Em caso de dúvidas, responda este e-mail.</p>'),
    ],
    whatsapp: "",
  },
  CONTRACT_USAGE: {
    subject: "Consumo de horas dos contratos — {{periodLabel}}",
    content: [
      text(
        "text1",
        "<h2>Consumo de horas dos contratos</h2><p>Olá,</p><p>Segue o consumo de horas de <strong>{{clientsCount}}</strong> cliente(s) referente a <strong>{{periodLabel}}</strong>: <strong>{{grandUsedHours}}</strong> utilizadas de <strong>{{grandContractedHours}}</strong> contratadas. A planilha em anexo traz os mesmos números.</p>"
      ),
      repeatContainer("container1", [
        text("text2", "<h3>{{clientName}}</h3>"),
        {
          id: "table1",
          name: "table1",
          type: "table",
          props: {
            hasHeader: true,
            cells: [
              ["Resumo do mês", "Horas"],
              ["Horas contratadas", "{{contractedHours}}"],
              ["Horas do contrato + extras do mês", "{{baseHours}} + {{extraHours}}"],
              ["Horas utilizadas", "{{usedHours}}"],
              ["Saldo restante", "{{remainingHours}}"],
              ["Horas excedentes", "{{exceededHours}}"],
              ["Consumo", "{{usagePercent}} ({{usageLevel}})"],
            ],
          },
        },
      ]),
      { id: "divider1", name: "divider1", type: "divider", props: { color: "#e2e8f0", thickness: 1, marginY: 16 } },
      text("text3", '<p style="color:#6b7280;font-size:13px">Este é um envio automático. Em caso de dúvidas, responda este e-mail.</p>'),
    ],
    whatsapp: "",
  },
};

/** A fresh copy (new block ids) of the built-in template for an event (and scope). */
export function defaultTemplate(event: MessageTemplateEvent, scope: MessageTemplateScope = "PER_CLIENT"): DefaultTemplate {
  const d = (scope === "ALL_CLIENTS" && ALL_CLIENTS_DEFAULTS[event]) || DEFAULTS[event];
  return { subject: d.subject, whatsapp: d.whatsapp, content: cloneWithNewIds(d.content) };
}
