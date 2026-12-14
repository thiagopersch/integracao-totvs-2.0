import { toZonedTime } from "date-fns-tz"
import { prisma } from "@/lib/prisma"
import { runAiToolCall, type AiChatMessage, type AiDeltaHandler, type AiToolDefinition } from "@/lib/ai"
import {
  AI_ENTITIES,
  validateRecord,
  type AiCatalogItem,
  type AiCatalogKey,
  type AiCatalogs,
  type AiEntityKey,
  type AiFieldDef,
  type AiRecordProposal,
} from "@/lib/ai/entities"
import { aiSettingsService } from "@/services/ai-settings.service"
import { createAssistantTools, type AssistantScope } from "@/services/ai-assistant-tools.service"
import type { ReferencedSource } from "@/lib/data-sources/prompt"
import type { InstructionSet } from "@/lib/ai/instructions"
import { getInstructionSet } from "@/queries/ai-instructions"
import { getAiAssistantEnabled } from "@/queries/ai-settings"
import { APP_TIME_ZONE } from "@/utils/format"

/** Max records per answer — keeps the preview reviewable and the tool output well under the token cap. */
const MAX_RECORDS = 40
/** Conversation turns sent back to the model (oldest dropped first). */
const MAX_HISTORY = 20

export interface AssistantResult {
  reply: string
  questions: string[]
  proposals: AiRecordProposal[]
  /** Assistant turn to keep in the client-side history (reply + the proposals as JSON). */
  assistantMessage: string
  /** Documentation pages searched for this answer. */
  sources: ReferencedSource[]
}

export interface ProposeInput {
  organizationId: string
  messages: AiChatMessage[]
  /** Entities the user may create (create permission) — the only ones offered to the model. */
  entities: AiEntityKey[]
  catalogs: AiCatalogs
  defaultAnalystId: string | null
  analystScope: string | undefined
  now?: Date
  /** What the search tools may read (grants and client access of the user). */
  permissions: string[]
  allowedClientIds: string[]
  /** Streams the tool-call JSON fragments as the model writes them. */
  onDelta?: AiDeltaHandler
  /** Reports what is being searched. */
  onStatus?: (label: string) => void
}

/** `description` is the editable block `tool.propose_records`; the parameters are what the code reads back. */
function proposeRecordsTool(entities: AiEntityKey[], description: string): AiToolDefinition {
  return {
    name: "propose_records",
    description,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["reply", "questions", "records"],
      properties: {
        reply: {
          type: "string",
          description:
            "Resposta ao usuário, em português e em markdown (listas, tabelas e blocos de código quando ajudarem).",
        },
        questions: {
          type: "array",
          items: { type: "string" },
          description: "Perguntas sobre dados faltantes ou ambíguos (vazio quando estiver tudo claro).",
        },
        records: {
          type: "array",
          description: `Registros a criar (máximo ${MAX_RECORDS}), na ordem em que devem ser criados.`,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["tempId", "entity", "fields"],
            properties: {
              tempId: {
                type: "string",
                description: 'id temporário único no lote (ex.: r1, r2) — outros registros o referenciam como "@r1"',
              },
              entity: { type: "string", enum: entities.length ? entities : ["none"], description: "tipo do cadastro" },
              fields: {
                type: "array",
                description: "campos do cadastro (chaves da seção ENTIDADES); omita os que não souber",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["key", "value"],
                  properties: {
                    key: { type: "string" },
                    value: { type: ["string", "null"] },
                  },
                },
              },
            },
          },
        },
      },
    },
  }
}

const CATALOG_TITLES: Record<AiCatalogKey, string> = {
  clients: "CLIENTES",
  branches: "FILIAIS (id | nome | clienteId)",
  analysts: "ANALISTAS",
  requesters: "SOLICITANTES (id | nome | clienteIds)",
  departments: "SETORES (id | nome | solicitanteIds vinculados)",
  demandTypes: "TIPOS DE DEMANDA",
  tags: "TAGS",
  contracts: "CONTRATOS (id | descrição | clienteId)",
  projects: "PROJETOS (id | nome | clienteId)",
  stages: "ETAPAS DE PROJETO (id | nome | projetoId)",
  users: "USUÁRIOS",
}

const lines = (items: AiCatalogItem[]) =>
  items.length
    ? items.map((i) => [i.id, i.name, ...(i.parentId !== undefined ? [i.parentId ?? "-"] : [])].join(" | ")).join("\n")
    : "(nenhum)"

function fieldLine(field: AiFieldDef) {
  const type =
    field.kind === "ref"
      ? `id de ${CATALOG_TITLES[field.ref!].split(" (")[0]}${refCreatable(field) ? " ou @tempId de um registro novo do lote" : ""}`
      : field.kind === "enum"
        ? field.options!.map((o) => `${o.value}=${o.label}`).join(", ")
        : {
            text: "texto",
            textarea: "texto longo",
            date: "YYYY-MM-DD",
            time: "HH:mm 24h",
            number: "número",
            bool: "true/false",
            color: "#RRGGBB",
          }[field.kind]
  return `  - ${field.key}${field.required ? " (obrigatório)" : ""}: ${field.label} — ${type}${field.hint ? `; ${field.hint}` : ""}`
}

const refCreatable = (field: AiFieldDef) => Object.values(AI_ENTITIES).some((d) => d.catalog === field.ref)

function todayLabel(now: Date) {
  const zoned = toZonedTime(now, APP_TIME_ZONE)
  const iso = `${zoned.getFullYear()}-${String(zoned.getMonth() + 1).padStart(2, "0")}-${String(zoned.getDate()).padStart(2, "0")}`
  const weekday = zoned.toLocaleDateString("pt-BR", { weekday: "long" })
  return `${iso} (${weekday})`
}

/** Last requester/department/type used per client — the defaults a person would pick by habit. */
async function recentDefaults(organizationId: string, clientIds: string[]) {
  if (!clientIds.length) return ""
  const latest = await prisma.demand.findMany({
    where: { organizationId, deletedAt: null, clientId: { in: clientIds } },
    orderBy: { date: "desc" },
    distinct: ["clientId"],
    select: {
      client: { select: { name: true } },
      demandRequesters: { select: { requester: { select: { id: true, name: true } } }, take: 1 },
      demandDepartments: { select: { department: { select: { id: true, name: true } } }, take: 1 },
      demandDemandTypes: { select: { demandType: { select: { id: true, name: true } } }, take: 1 },
    },
  })
  return latest
    .map((d) => {
      const requester = d.demandRequesters[0]?.requester
      const department = d.demandDepartments[0]?.department
      const demandType = d.demandDemandTypes[0]?.demandType
      return `${d.client.name}: solicitante ${requester?.name ?? "-"} (${requester?.id ?? "-"}), setor ${department?.name ?? "-"} (${department?.id ?? "-"}), tipo ${demandType?.name ?? "-"} (${demandType?.id ?? "-"})`
    })
    .join("\n")
}

/** The prompt text comes from `input.instructions` (blocks edited in the AI tab, defaults in
 *  lib/ai/instruction-registry.ts); here only the live data is added and everything is put in order. */
export function buildSystemPrompt(input: {
  entities: AiEntityKey[]
  catalogs: AiCatalogs
  defaultAnalystId: string | null
  demandDefaults: string
  instructions: InstructionSet
  now: Date
}) {
  const { catalogs, entities, instructions } = input
  const defaultAnalyst = catalogs.analysts?.find((a) => a.id === input.defaultAnalystId)
  const entitySections = entities.map((key) => {
    const def = AI_ENTITIES[key]
    const rules = instructions.text(`entity.${key}.rules`)
    return [`### ${def.label} (entity: ${key})`, ...(rules ? [`  ${rules}`] : []), ...def.fields.map(fieldLine)].join(
      "\n"
    )
  })
  const catalogSections = (Object.keys(CATALOG_TITLES) as AiCatalogKey[])
    .filter((k) => catalogs[k])
    .map((k) => `${CATALOG_TITLES[k]}:\n${lines(catalogs[k]!)}`)

  const recordRules = [
    instructions.text("assistant.records"),
    ...(entities.includes("demand")
      ? [
          instructions.text("assistant.analyst-default", {
            defaultAnalyst: defaultAnalyst ? `${defaultAnalyst.name} (${defaultAnalyst.id})` : "nenhum — pergunte",
          }),
        ]
      : []),
    instructions.text("assistant.record-limit", { maxRecords: MAX_RECORDS }),
  ]

  // Paragraphs: a switched-off block leaves no gap.
  return [
    instructions.text("assistant.persona"),
    instructions.text("assistant.questions"),
    recordRules.filter(Boolean).join("\n"),
    instructions.custom("ASSISTANT"),
    ["ENTIDADES (campos aceitos em fields):", ...entitySections].join("\n"),
    ...catalogSections,
    ...(entities.includes("demand") ? [`ÚLTIMOS LANÇAMENTOS POR CLIENTE:\n${input.demandDefaults || "(nenhum)"}`] : []),
    instructions.text("general.documentation-guidance"),
    `HOJE: ${todayLabel(input.now)}`,
  ]
    .filter(Boolean)
    .join("\n\n")
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

/** Normalizes one raw value against its field: unknown enum values and malformed dates/times are dropped. */
function normalize(field: AiFieldDef, raw: string): string {
  if (!raw) return ""
  switch (field.kind) {
    case "enum": {
      const match = field.options?.find(
        (o) => o.value === raw.toUpperCase() || o.label.toLowerCase() === raw.toLowerCase()
      )
      return match?.value ?? ""
    }
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : ""
    case "time":
      return /^\d{1,2}:\d{2}$/.test(raw) ? raw.padStart(5, "0") : ""
    case "bool":
      return ["true", "sim", "yes", "1"].includes(raw.toLowerCase()) ? "true" : "false"
    case "number":
      return raw.replace(",", ".")
    default:
      return raw.slice(0, 20000)
  }
}

/** Turns the raw tool output into proposals: unknown entities/fields are dropped, ids outside the
 *  catalogs and refs to records not in the batch are cleared, defaults applied, then every rule of
 *  the entity's create action is checked (errors shown on the card). */
export function toProposals(
  raw: unknown,
  ctx: { entities: AiEntityKey[]; catalogs: AiCatalogs; analystScope?: string | null; defaultAnalystId?: string | null }
): AiRecordProposal[] {
  const list = Array.isArray((raw as { records?: unknown })?.records) ? (raw as { records: unknown[] }).records : []
  const seen = new Set<string>()
  const records = list.slice(0, MAX_RECORDS).flatMap((item, index) => {
    const r = (item ?? {}) as { tempId?: unknown; entity?: unknown; fields?: unknown }
    const entity = str(r.entity) as AiEntityKey
    if (!ctx.entities.includes(entity)) return []
    let tempId = str(r.tempId).replace(/^@/, "") || `r${index + 1}`
    if (seen.has(tempId)) tempId = `${tempId}-${index + 1}`
    seen.add(tempId)
    const rawFields = new Map<string, string>()
    for (const f of Array.isArray(r.fields) ? r.fields : []) {
      const key = str((f as { key?: unknown })?.key)
      if (key) rawFields.set(key, str((f as { value?: unknown })?.value))
    }
    return [{ tempId, entity, rawFields }]
  })

  const tempIds = new Map(records.map((r) => [r.tempId, r.entity]))
  return records.map(({ tempId, entity, rawFields }) => {
    const def = AI_ENTITIES[entity]
    const values: Record<string, string> = {}
    for (const field of def.fields) {
      let value = normalize(field, rawFields.get(field.key) ?? "")
      if (field.kind === "ref" && value) {
        if (value.startsWith("@")) {
          const target = tempIds.get(value.slice(1))
          if (!target || AI_ENTITIES[target].catalog !== field.ref || value.slice(1) === tempId) value = ""
        } else if (field.ref && ctx.catalogs[field.ref] && !ctx.catalogs[field.ref]!.some((i) => i.id === value)) {
          value = ""
        }
      }
      values[field.key] = value || def.defaults?.[field.key] || ""
    }
    if (entity === "demand") {
      values.analystId ||= ctx.defaultAnalystId ?? ""
      values.description ||= values.name
    }
    const errors = validateRecord(entity, values, {
      catalogs: ctx.catalogs,
      batch: records,
      analystScope: ctx.analystScope,
    })
    return { tempId, entity, values, errors }
  })
}

export const aiAssistantService = {
  /** Cached (the dashboard layout asks on every navigation); saveAiSettings invalidates it. */
  async isEnabled(organizationId: string) {
    return getAiAssistantEnabled(organizationId)
  },

  async propose(input: ProposeInput): Promise<AssistantResult> {
    const config = await aiSettingsService.getClientConfig(input.organizationId)
    if (!config) throw new Error("Assistente IA não configurado — configure em Configurações > Assistente IA")
    const demandDefaults = input.entities.includes("demand")
      ? await recentDefaults(
          input.organizationId,
          (input.catalogs.clients ?? []).map((c) => c.id)
        )
      : ""
    const instructions = await getInstructionSet(input.organizationId)
    const system = buildSystemPrompt({
      entities: input.entities,
      catalogs: input.catalogs,
      defaultAnalystId: input.defaultAnalystId,
      demandDefaults,
      instructions,
      now: input.now ?? new Date(),
    })
    // History must start with a user turn on every provider.
    let messages = input.messages.slice(-MAX_HISTORY)
    while (messages.length && messages[0].role !== "user") messages = messages.slice(1)
    if (!messages.length) throw new Error("Escreva sua pergunta ou o que deseja cadastrar")

    const scope: AssistantScope = {
      organizationId: input.organizationId,
      permissions: input.permissions,
      allowedClientIds: input.allowedClientIds,
      analystScope: input.analystScope,
    }
    const search = createAssistantTools(scope, input.onStatus, config, instructions)
    const result = await runAiToolCall(
      config,
      system,
      messages,
      proposeRecordsTool(input.entities, instructions.text("tool.propose_records")),
      input.onDelta,
      search.agent
    )
    const raw = (result.toolInput ?? {}) as { reply?: unknown; questions?: unknown }
    const proposals = toProposals(result.toolInput, input)
    const questions = Array.isArray(raw.questions) ? raw.questions.map(str).filter(Boolean) : []
    const reply =
      str(raw.reply) ||
      result.text ||
      (proposals.length
        ? "Registros montados — revise e confirme."
        : questions.length
          ? "Preciso de algumas informações:"
          : "Não consegui montar nada com essas informações.")

    const compact = proposals.map(({ tempId, entity, values }) => ({
      tempId,
      entity,
      fields: Object.fromEntries(Object.entries(values).filter(([, v]) => v)),
    }))
    const assistantMessage = [
      reply,
      questions.length ? `Perguntas: ${questions.join(" | ")}` : "",
      proposals.length ? `Registros propostos (JSON): ${JSON.stringify(compact)}` : "",
    ]
      .filter(Boolean)
      .join("\n")
    return { reply, questions, proposals, assistantMessage, sources: search.sources() }
  },
}
