import { z } from "zod"
import {
  deleteAiConversation,
  getAiAssistantBubbleEnabled,
  getAiAssistantData,
  getAiConversation,
  listAiConversationHistory,
  proposeRecordsWithAi,
  saveAiConversation,
} from "@/actions/ai-assistant"
import { createRecord } from "@/components/ai-assistant/create-record"
import {
  AI_ENTITIES,
  AI_ENTITY_KEYS,
  belongsToParent,
  isRef,
  orderForCreation,
  parentFields,
  pendingRefs,
  recordTitle,
  validateRecord,
  type AiCatalogs,
} from "@/lib/ai/entities"
import { buildHistory, withSources } from "@/lib/ai/history"
import { MobileApiError } from "@/lib/mobile-api"
import { rpc, str, type RpcModule } from "../define"

/**
 * The web's floating assistant (components/ai-assistant). The conversation lives in the app; the
 * cards' rules (validation, reference options, creation order, create actions) run here, on the same
 * lib/ai/entities the web uses, so the app keeps no copy of them. Every call is scoped by the actions.
 */
const proposalSchema = z.object({
  key: z.string().max(100),
  tempId: z.string().max(100),
  entity: z.enum(AI_ENTITY_KEYS),
  values: z.record(z.string(), z.string().max(20000)),
})
const proposalsSchema = z.array(proposalSchema).max(200)
type Proposal = z.infer<typeof proposalSchema>

function parseProposals(input: unknown): Proposal[] {
  const parsed = proposalsSchema.safeParse(input)
  if (!parsed.success) throw new MobileApiError(400, "INVALID_BODY", "Cards inválidos.")
  return parsed.data
}

const turnSchema = z.object({
  chat: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).min(1).max(200),
  pending: z.array(z.object({ tempId: z.string(), entity: z.string(), values: z.record(z.string(), z.string()) })).max(200),
  hadCards: z.boolean(),
})

/** What one card shows: the web ProposalCard's title, fields, reference options and errors. */
function describe(proposal: Proposal, batch: Proposal[], catalogs: AiCatalogs, analystScope: string | null) {
  const def = AI_ENTITIES[proposal.entity]
  const { values } = proposal
  const dependency = pendingRefs(def, values)
    .map((id) => batch.find((p) => p.tempId === id))
    .find(Boolean)
  return {
    key: proposal.key,
    label: def.label,
    title: recordTitle(proposal.entity, values),
    errors: validateRecord(proposal.entity, values, { catalogs, batch, analystScope }),
    waitingFor: dependency ? recordTitle(dependency.entity, dependency.values) : null,
    fields: def.fields.map((field) => {
      const parents = parentFields(field)
        .map((key) => values[key] ?? "")
        .filter(Boolean)
      const options =
        field.kind === "enum"
          ? (field.options ?? []).map((o) => ({ id: o.value, name: o.label }))
          : field.kind === "ref"
            ? [
                ...batch
                  .filter((p) => p.key !== proposal.key && AI_ENTITIES[p.entity].catalog === field.ref)
                  .map((p) => ({ id: `@${p.tempId}`, name: `(novo) ${recordTitle(p.entity, p.values)}` })),
                ...(catalogs[field.ref!] ?? [])
                  .filter(
                    (i) =>
                      i.parentId === undefined ||
                      parents.every((parent) => !isRef(parent) && belongsToParent(i, parent))
                  )
                  .map((i) => ({ id: i.id, name: i.name })),
              ]
            : undefined
      return { key: field.key, label: field.label, kind: field.kind, required: !!field.required, options }
    }),
  }
}

export const assistant: RpcModule = {
  "assistant.enabled": rpc("session", async () => {
    if (!(await getAiAssistantBubbleEnabled())) return { enabled: false, entities: [] }
    const data = await getAiAssistantData()
    return { enabled: true, entities: data.entities.map((e) => AI_ENTITIES[e].label) }
  }),
  // The history the model sees is trimmed here (lib/ai/history), like the web client does it.
  "assistant.propose": rpc("session", async (_ctx, input: unknown) => {
    const parsed = turnSchema.safeParse(input)
    if (!parsed.success) throw new MobileApiError(400, "INVALID_BODY", "Mensagem inválida.")
    const { chat, pending, hadCards } = parsed.data
    const result = await proposeRecordsWithAi(buildHistory(chat, pending, hadCards))
    return result.success ? { ...result, display: withSources(result.reply, result.sources) } : result
  }),
  "assistant.review": rpc("session", async (_ctx, input: unknown) => {
    const batch = parseProposals(input)
    if (!batch.length) return { cards: [], order: [] }
    const { catalogs, analystScope } = await getAiAssistantData()
    return {
      cards: batch.map((p) => describe(p, batch, catalogs, analystScope)),
      order: orderForCreation(batch).map((p) => p.key),
    }
  }),
  // Not shaped `{ success }`: a refused record answers with the field errors the card shows.
  "assistant.create": rpc("session", async (_ctx, input: unknown) => {
    const [proposal] = parseProposals([input])
    const result = await createRecord(proposal.entity, proposal.values)
    return { ok: result.success, id: result.id ?? null, error: result.error ?? null, errors: result.errors ?? {} }
  }),
  "assistant.history": rpc("session", (_ctx, search: unknown) => listAiConversationHistory(str(search))),
  "assistant.conversation": rpc("session", (_ctx, id: unknown) => getAiConversation(str(id))),
  "assistant.save": rpc("session", (_ctx, input: unknown) => saveAiConversation(input)),
  "assistant.delete": rpc("session", (_ctx, id: unknown) => deleteAiConversation(str(id))),
}
