import { allowedAttachmentTypes, defaultAttachmentFileName, type TemplateAttachment } from "./attachments"
import { cloneWithNewIds } from "./block-tree-utils"
import type { BlockTree } from "./block-types"
import { defaultTemplate } from "./defaults"
import {
  MESSAGE_EVENT_LABELS,
  type MessageChannel,
  type MessageTemplateEvent,
  type MessageTemplateScope,
} from "./events"

/**
 * Pre-defined models offered by "Usar modelo" on a new template. They live in code, so the original
 * can never be changed or deleted: picking one only loads a COPY into the editor, which becomes the
 * user's own template when saved.
 */
export interface MessageModel {
  /** Stable id (never reused) — safe to reference from the UI. */
  id: string
  name: string
  description: string
  /** Section of the gallery. */
  group: string
  event: MessageTemplateEvent
  channel: MessageChannel
  scope: MessageTemplateScope
  subject: string
  content: BlockTree
  bodyText: string
  attachments: TemplateAttachment[]
  /** CONTRACT_USAGE per client: the % of consumption that fires the model. */
  usageThresholds: number[]
}

const text = (id: string, html: string) => ({ id, name: id, type: "text" as const, props: { html } })
const divider = (id: string) => ({
  id,
  name: id,
  type: "divider" as const,
  props: { color: "#e2e8f0", thickness: 1, marginY: 16 },
})
const footer = (id: string, html = "Este é um aviso automático. Em caso de dúvidas, responda este e-mail.") =>
  text(id, `<p style="color:#6b7280;font-size:13px">${html}</p>`)
const box = (id: string, colors: { bg: string; border: string }, children: BlockTree, visibleIf?: string) => ({
  id,
  name: id,
  type: "container" as const,
  props: {
    marginY: 8,
    marginX: 0,
    paddingY: 12,
    paddingX: 16,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 6,
    ...(visibleIf ? { visibleIf } : {}),
  },
  children: children as never,
})

const USAGE_SUMMARY_TABLE = {
  id: "table1",
  name: "table1",
  type: "table" as const,
  props: {
    hasHeader: true,
    cells: [
      ["Resumo do mês", "Horas"],
      ["Horas contratadas (contrato + extras)", "{{contractedHours}}"],
      ["Horas utilizadas", "{{usedHours}}"],
      ["Saldo restante", "{{remainingHours}}"],
      ["Horas excedentes", "{{exceededHours}}"],
      ["Consumo", "{{usagePercent}}"],
    ],
  },
}

interface UsageModelSpec {
  threshold: number
  name: string
  description: string
  subject: string
  heading: string
  lead: string
  advice: string
  colors: { bg: string; border: string; accent: string }
  /** Adds the "horas excedidas" notice (only shown when the month went over). */
  exceededNotice?: boolean
}

function usageModel(spec: UsageModelSpec): MessageModel {
  const content: BlockTree = [
    text("text1", `<h2>${spec.heading}</h2><p>Olá, <strong>{{recipientName}}</strong>.</p>`),
    text("text2", `<p>${spec.lead}</p>`),
    box("container1", spec.colors, [
      text(
        "text3",
        `<p style="font-size:26px;color:${spec.colors.accent}"><strong>{{usagePercent}}</strong></p><p>das horas contratadas de <strong>{{periodLabel}}</strong> já foram consumidas ({{usedHours}} de {{contractedHours}}).</p>`
      ),
    ]),
    USAGE_SUMMARY_TABLE,
    ...(spec.exceededNotice
      ? [
          box(
            "container2",
            { bg: "#fef2f2", border: "#fecaca" },
            [
              text(
                "text4",
                "<p><strong>As horas contratadas do mês foram excedidas</strong> em {{exceededHours}}. As horas adicionais serão tratadas conforme o contrato.</p>"
              ),
            ],
            "isExceeded"
          ),
        ]
      : []),
    text("text5", `<p>${spec.advice}</p>`),
    divider("divider1"),
    footer("text6"),
  ]
  return {
    id: `contract-usage-${spec.threshold}`,
    name: spec.name,
    description: spec.description,
    group: "Consumo de horas do contrato",
    event: "CONTRACT_USAGE",
    channel: "EMAIL",
    scope: "PER_CLIENT",
    subject: spec.subject,
    content,
    bodyText: "",
    attachments: [],
    usageThresholds: [spec.threshold],
  }
}

const USAGE_MODELS: MessageModel[] = [
  usageModel({
    threshold: 80,
    name: "Aviso de consumo — 80%",
    description: "Primeiro aviso: o cliente já usou 80% das horas do mês. Tom informativo.",
    subject: "Contrato {{clientName}} — {{usageThreshold}} das horas de {{periodLabel}} consumidas",
    heading: "Consumo de horas do contrato",
    lead: "Informamos que o consumo de horas do contrato de <strong>{{clientName}}</strong> atingiu <strong>{{usageThreshold}}</strong> do total contratado em <strong>{{periodLabel}}</strong>.",
    advice:
      "Restam <strong>{{remainingHours}}</strong> no mês. Se prevê mais demandas, podemos alinhar a contratação de horas adicionais.",
    colors: { bg: "#fefce8", border: "#fde68a", accent: "#a16207" },
  }),
  usageModel({
    threshold: 85,
    name: "Aviso de consumo — 85%",
    description: "Reforço intermediário: 85% das horas do mês consumidas.",
    subject: "Atenção: contrato {{clientName}} em {{usageThreshold}} das horas de {{periodLabel}}",
    heading: "Atenção ao consumo de horas",
    lead: "O consumo de horas do contrato de <strong>{{clientName}}</strong> chegou a <strong>{{usageThreshold}}</strong> em <strong>{{periodLabel}}</strong>.",
    advice:
      "O saldo restante é de <strong>{{remainingHours}}</strong>. Recomendamos priorizar as demandas mais importantes até o fim do mês.",
    colors: { bg: "#fffbeb", border: "#fcd34d", accent: "#b45309" },
  }),
  usageModel({
    threshold: 90,
    name: "Aviso de consumo — 90% (crítico)",
    description: "Situação crítica: 90% das horas consumidas, saldo quase esgotado.",
    subject: "[Crítico] Contrato {{clientName}} — {{usageThreshold}} das horas de {{periodLabel}} consumidas",
    heading: "Consumo crítico de horas",
    lead: "O contrato de <strong>{{clientName}}</strong> já consumiu <strong>{{usageThreshold}}</strong> das horas de <strong>{{periodLabel}}</strong> e o saldo está próximo do fim.",
    advice:
      "Restam apenas <strong>{{remainingHours}}</strong>. Para não interromper o atendimento, entre em contato para contratar horas adicionais.",
    colors: { bg: "#fff7ed", border: "#fed7aa", accent: "#c2410c" },
  }),
  usageModel({
    threshold: 100,
    name: "Aviso de consumo — 100% (horas esgotadas)",
    description: "As horas do mês acabaram (ou foram excedidas). Mostra o aviso de horas excedentes quando houver.",
    subject: "[Horas esgotadas] Contrato {{clientName}} — {{periodLabel}}",
    heading: "As horas contratadas do mês foram consumidas",
    lead: "O contrato de <strong>{{clientName}}</strong> atingiu <strong>{{usageThreshold}}</strong> das horas de <strong>{{periodLabel}}</strong>.",
    advice: "Para seguir com novas demandas neste mês, entre em contato conosco para formalizar horas adicionais.",
    colors: { bg: "#fef2f2", border: "#fecaca", accent: "#b91c1c" },
    exceededNotice: true,
  }),
]

const DEFAULT_GROUPS: Partial<Record<MessageTemplateEvent, string>> = {
  CONTRACT_USAGE: "Consumo de horas do contrato",
  DEMAND_REPORT: "Relatório de demandas",
  BACKUP_FAILED: "Falhas",
  SOAP_FAILED: "Falhas",
  INTEGRATION_TEST_FAILED: "Falhas",
  SHEET_SYNC_FAILED: "Falhas",
  RUBEUS_SYNC_FAILED: "Falhas",
  BACKUP_SUCCEEDED: "Monitoramento",
  RUBEUS_ERRORS_SPIKE: "Monitoramento",
  LOGIN_SUSPICIOUS: "Monitoramento",
  TASK_ASSIGNED: "Projetos",
  TASK_DUE_SOON: "Projetos",
  TASK_OVERDUE: "Projetos",
  TASK_DUE_DIGEST: "Projetos",
  TASK_HOURS_EXCEEDED: "Projetos",
  RISKS_DETECTED: "Projetos",
  PASSWORD_RESET: "Conta",
  PASSWORD_CHANGED: "Conta",
  GENERAL: "Notificações do sistema",
}

/** One e-mail model per notification type (each has its own event). */
const NOTIFICATION_EVENTS: MessageTemplateEvent[] = [
  "BACKUP_SUCCEEDED",
  "LOGIN_SUSPICIOUS",
  "INTEGRATION_TEST_FAILED",
  "SHEET_SYNC_FAILED",
  "RUBEUS_SYNC_FAILED",
  "RUBEUS_ERRORS_SPIKE",
  "TASK_ASSIGNED",
  "TASK_DUE_SOON",
  "TASK_OVERDUE",
  "TASK_DUE_DIGEST",
  "TASK_HOURS_EXCEEDED",
  "RISKS_DETECTED",
]

/** The built-in default of an event/scope/channel as a model — "Padrão do sistema". */
function systemModel(event: MessageTemplateEvent, scope: MessageTemplateScope, channel: MessageChannel): MessageModel {
  const d = defaultTemplate(event, scope)
  const where = scope === "ALL_CLIENTS" ? "todos os clientes" : channel === "WHATSAPP" ? "WhatsApp" : "e-mail"
  return {
    id: `system-${event.toLowerCase()}-${scope.toLowerCase()}-${channel.toLowerCase()}`,
    name: `Padrão do sistema — ${MESSAGE_EVENT_LABELS[event]} (${where})`,
    description:
      channel === "WHATSAPP"
        ? "Mensagem curta com os dados principais, no formato do WhatsApp."
        : scope === "ALL_CLIENTS"
          ? "Um único e-mail com o resumo de todos os clientes da regra de envio."
          : "O mesmo e-mail que o sistema envia quando você não tem template próprio.",
    group: DEFAULT_GROUPS[event] ?? "Outros",
    event,
    channel,
    scope,
    subject: channel === "EMAIL" ? d.subject : "",
    content: channel === "EMAIL" ? d.content : [],
    bodyText: channel === "WHATSAPP" ? d.whatsapp : "",
    attachments:
      channel === "EMAIL"
        ? allowedAttachmentTypes(event, scope).map((type) => ({
            type,
            fileName: defaultAttachmentFileName(type, scope),
          }))
        : [],
    usageThresholds: [],
  }
}

const ALERT_GENERAL: MessageModel = {
  id: "general-alert",
  name: "Notificação com destaque de alerta",
  description: "Para avisos do sistema que pedem atenção: caixa em destaque e botão para abrir o sistema.",
  group: "Notificações do sistema",
  event: "GENERAL",
  channel: "EMAIL",
  scope: "PER_CLIENT",
  subject: "[Alerta] {{title}}",
  content: [
    text("text1", "<h2>{{title}}</h2>"),
    box("container1", { bg: "#fef2f2", border: "#fecaca" }, [text("text2", "<p>{{message}}</p>")]),
    {
      id: "button1",
      name: "button1",
      type: "button" as const,
      props: {
        label: "Abrir no sistema",
        href: "/notifications",
        linkType: "app" as const,
        bgColor: "#dc2626",
        textColor: "#ffffff",
        radius: 6,
        paddingY: 10,
        paddingX: 20,
        align: "left" as const,
      },
    },
    divider("divider1"),
    footer("text3", "Você recebeu este e-mail porque as notificações por e-mail estão ativadas no seu perfil."),
  ],
  bodyText: "",
  attachments: [],
  usageThresholds: [],
}

/** Every model, in gallery order. A fresh copy (new block ids) on each call. */
export function messageModels(): MessageModel[] {
  const all: MessageModel[] = [
    ...USAGE_MODELS,
    systemModel("CONTRACT_USAGE", "PER_CLIENT", "EMAIL"),
    systemModel("CONTRACT_USAGE", "ALL_CLIENTS", "EMAIL"),
    systemModel("CONTRACT_USAGE", "PER_CLIENT", "WHATSAPP"),
    systemModel("DEMAND_REPORT", "PER_CLIENT", "EMAIL"),
    systemModel("DEMAND_REPORT", "ALL_CLIENTS", "EMAIL"),
    systemModel("DEMAND_REPORT", "PER_CLIENT", "WHATSAPP"),
    systemModel("BACKUP_FAILED", "PER_CLIENT", "EMAIL"),
    systemModel("BACKUP_FAILED", "PER_CLIENT", "WHATSAPP"),
    systemModel("SOAP_FAILED", "PER_CLIENT", "EMAIL"),
    systemModel("SOAP_FAILED", "PER_CLIENT", "WHATSAPP"),
    ...NOTIFICATION_EVENTS.map((event) => systemModel(event, "PER_CLIENT", "EMAIL")),
    systemModel("PASSWORD_RESET", "PER_CLIENT", "EMAIL"),
    systemModel("PASSWORD_CHANGED", "PER_CLIENT", "EMAIL"),
    systemModel("GENERAL", "PER_CLIENT", "EMAIL"),
    ALERT_GENERAL,
    systemModel("GENERAL", "PER_CLIENT", "WHATSAPP"),
  ]
  return all.map((model) => ({
    ...model,
    content: cloneWithNewIds(model.content),
    attachments: model.attachments.map((a) => ({ ...a })),
    usageThresholds: [...model.usageThresholds],
  }))
}

export function messageModelById(id: string): MessageModel | undefined {
  return messageModels().find((model) => model.id === id)
}

/** Models grouped for the gallery, keeping the order of `messageModels`. */
export function messageModelGroups(): { label: string; models: MessageModel[] }[] {
  const groups = new Map<string, MessageModel[]>()
  for (const model of messageModels()) groups.set(model.group, [...(groups.get(model.group) ?? []), model])
  return [...groups].map(([label, models]) => ({ label, models }))
}
