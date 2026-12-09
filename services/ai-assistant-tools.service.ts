import type { AiAgentTools, AiClientConfig, AiToolDefinition } from "@/lib/ai/types"
import type { ReferencedSource } from "@/lib/data-sources/prompt"
import { buildInstructionSet, type InstructionSet } from "@/lib/ai/instructions"
import { hasPermission } from "@/lib/permissions"
import { prisma } from "@/lib/prisma"
import type { Prisma } from "@/generated/prisma/client"
import { clientDashboardService } from "@/services/client-dashboard.service"
import { dataSourceKnowledgeService } from "@/services/data-source-knowledge.service"
import { searchDemandIds } from "@/services/demand.service"
import { lookupService, type LookupEntity } from "@/services/lookup.service"

/**
 * Read-only tools the assistant searches with before answering. Each is offered only with the `read`
 * grant of its data and stays inside the organization, the user's clients and the analyst scope.
 * Whatever they return goes to the AI provider: never add rates, money, TBC or credential columns.
 */

export interface AssistantScope {
  organizationId: string
  permissions: string[]
  allowedClientIds: string[]
  /** Restricts demands to one analyst (users without analysts:read). */
  analystScope: string | undefined
}

const MAX_RESULT_CHARS = 14_000
const MAX_DEMANDS = 20

const SEARCHABLE: Record<string, string> = {
  clients: "clients",
  projects: "projects",
  requesters: "requesters",
  departments: "departments",
  analysts: "analysts",
  "demand-types": "demand_types",
  tags: "tags",
}

const DEMAND_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const

/** Resources that give the assistant something to look up. */
export const ASSISTANT_READ_RESOURCES = [...Object.values(SEARCHABLE), "demands", "contracts"]

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(text(v)) ? new Date(`${text(v)}T00:00:00.000Z`) : undefined)
const hours = (minutes: number | null | undefined) => Math.round(((minutes ?? 0) / 60) * 100) / 100

function tool(name: string, description: string, properties: Record<string, unknown>): AiToolDefinition {
  return {
    name,
    description,
    parameters: { type: "object", additionalProperties: false, required: Object.keys(properties), properties },
  }
}

const optional = (description: string) => ({ type: ["string", "null"], description })

/** Parameters are what `run` reads; every description is an editable block (`tool.<name>`). */
function definitions(scope: AssistantScope, instructions: InstructionSet): AiToolDefinition[] {
  const describe = (name: string) => instructions.text(`tool.${name}`)
  const can = (resource: string) => hasPermission(scope.permissions, resource, "read")
  const searchable = Object.keys(SEARCHABLE).filter((e) => can(SEARCHABLE[e]))
  return [
    tool(
      "search_docs",
      describe("search_docs"),
      {
        query: {
          type: "string",
          description:
            "Palavras-chave do assunto, completando com o contexto da conversa (nomes de módulo, tabela, rotina). Se não achar, tente sinônimos.",
        },
      }
    ),
    ...(searchable.length
      ? [
          tool("search_records", describe("search_records"), {
            entity: { type: "string", enum: searchable },
            term: optional("Parte do nome; null lista os primeiros."),
          }),
        ]
      : []),
    ...(can("demands")
      ? [
          tool(
            "query_demands",
            describe("query_demands"),
            {
              clientId: optional("id do cliente; null = todos os permitidos"),
              analystId: optional("id do analista"),
              from: optional("data inicial YYYY-MM-DD"),
              to: optional("data final YYYY-MM-DD (inclusive)"),
              status: { type: ["string", "null"], enum: [...DEMAND_STATUSES, null] },
              search: optional("texto presente em nome, descrição ou cadastros relacionados"),
            }
          ),
        ]
      : []),
    ...(can("contracts")
      ? [
          tool("client_contracts", describe("client_contracts"), {
            clientId: { type: "string" },
            year: { type: ["integer", "null"], description: "null = ano atual" },
          }),
        ]
      : []),
    ...(can("projects")
      ? [
          tool(
            "client_projects",
            describe("client_projects"),
            { clientId: { type: "string" } }
          ),
        ]
      : []),
  ]
}

/** Requesters and departments have no client scope of their own: keep the unlinked ones and those of allowed clients. */
async function visibleIds(entity: "requesters" | "departments", ids: string[], allowedClientIds: string[]) {
  const where = { id: { in: ids } }
  const rows =
    entity === "requesters"
      ? (
          await prisma.requester.findMany({
            where,
            select: { id: true, requesterClients: { select: { clientId: true } } },
          })
        ).map((r) => ({
          id: r.id,
          clients: r.requesterClients,
        }))
      : (
          await prisma.department.findMany({
            where,
            select: { id: true, departmentClients: { select: { clientId: true } } },
          })
        ).map((d) => ({
          id: d.id,
          clients: d.departmentClients,
        }))
  return new Set(
    rows
      .filter((r) => !r.clients.length || r.clients.some((c) => allowedClientIds.includes(c.clientId)))
      .map((r) => r.id)
  )
}

async function queryDemands(scope: AssistantScope, input: Record<string, unknown>) {
  const clientId = text(input.clientId)
  if (clientId && !scope.allowedClientIds.includes(clientId)) return "Cliente fora do escopo de acesso do usuário."
  const analystId = text(input.analystId)
  const status = DEMAND_STATUSES.find((s) => s === text(input.status))
  const search = text(input.search)
  const from = day(input.from)
  const to = day(input.to)

  const where: Prisma.DemandWhereInput = {
    organizationId: scope.organizationId,
    deletedAt: null,
    clientId: clientId || { in: scope.allowedClientIds },
    AND: [
      ...(scope.analystScope ? [{ demandAnalysts: { some: { analystId: scope.analystScope } } }] : []),
      ...(analystId ? [{ demandAnalysts: { some: { analystId } } }] : []),
    ],
    ...(from || to ? { date: { gte: from, lte: to } } : {}),
    ...(status ? { status } : {}),
    ...(search ? { id: { in: await searchDemandIds(search, scope.organizationId) } } : {}),
  }

  const [total, byClient, byStatus, latest] = await Promise.all([
    prisma.demand.aggregate({ where, _count: true, _sum: { durationMinutes: true } }),
    prisma.demand.groupBy({
      by: ["clientId"],
      where,
      _count: true,
      _sum: { durationMinutes: true },
      orderBy: { _sum: { durationMinutes: "desc" } },
      take: 15,
    }),
    prisma.demand.groupBy({ by: ["status"], where, _count: true }),
    prisma.demand.findMany({
      where,
      orderBy: { date: "desc" },
      take: MAX_DEMANDS,
      select: {
        name: true,
        date: true,
        status: true,
        durationMinutes: true,
        client: { select: { name: true } },
        demandAnalysts: { select: { analyst: { select: { name: true } } } },
      },
    }),
  ])
  const clients = await prisma.client.findMany({
    where: { id: { in: byClient.map((c) => c.clientId) } },
    select: { id: true, name: true },
  })

  return JSON.stringify({
    quantidade: total._count,
    horas: hours(total._sum.durationMinutes),
    porCliente: byClient.map((c) => ({
      cliente: clients.find((x) => x.id === c.clientId)?.name,
      quantidade: c._count,
      horas: hours(c._sum?.durationMinutes),
    })),
    porStatus: byStatus.map((s) => ({ status: s.status, quantidade: s._count })),
    maisRecentes: latest.map((d) => ({
      data: d.date.toISOString().slice(0, 10),
      nome: d.name,
      cliente: d.client.name,
      analistas: d.demandAnalysts.map((a) => a.analyst.name),
      status: d.status,
      horas: hours(d.durationMinutes),
    })),
  })
}

async function run(
  scope: AssistantScope,
  name: string,
  input: Record<string, unknown>,
  sources: Map<string, ReferencedSource>,
  ai?: AiClientConfig
) {
  if (name === "search_docs") {
    const found = await dataSourceKnowledgeService.retrieve(
      scope.organizationId,
      text(input.query),
      ai && { config: ai }
    )
    for (const source of found.sources) sources.set(source.link, source)
    const answer = found.block || "Nada encontrado na documentação cadastrada para essa busca."
    return found.warning ? `${answer}\n${found.warning}` : answer
  }
  if (name === "search_records") {
    const entity = text(input.entity) as LookupEntity
    let { items } = await lookupService.search(entity, scope, { q: text(input.term), limit: 20 })
    if (entity === "requesters" || entity === "departments") {
      const visible = await visibleIds(
        entity,
        items.map((i) => i.id),
        scope.allowedClientIds
      )
      items = items.filter((i) => visible.has(i.id))
    }
    return items.length ? items.map((i) => `${i.id} | ${i.label}`).join("\n") : "Nenhum cadastro encontrado."
  }
  if (name === "query_demands") return queryDemands(scope, input)

  const clientId = text(input.clientId)
  if (!scope.allowedClientIds.includes(clientId)) return "Cliente fora do escopo de acesso do usuário."
  if (name === "client_contracts") {
    const year = typeof input.year === "number" ? input.year : new Date().getFullYear()
    const data = await clientDashboardService.getContracts(scope.organizationId, clientId, year)
    const { activeContracts, monthlyHours, usedInYear } = data.kpis
    return JSON.stringify({
      ano: year,
      activeContracts,
      monthlyHours,
      usedInYear,
      usoMensal: data.usage,
      horasExtras: data.extraHours,
    })
  }
  const { kpis, status, health, progress, budget } = await clientDashboardService.getProjects(
    scope.organizationId,
    clientId
  )
  return JSON.stringify({ kpis, status, saude: health, andamento: progress, horas: budget })
}

const STATUS_LABELS: Record<string, string> = {
  search_docs: "Buscando na documentação...",
  search_records: "Procurando nos cadastros...",
  query_demands: "Consultando demandas...",
  client_contracts: "Consultando contratos...",
  client_projects: "Consultando projetos...",
}

export function createAssistantTools(
  scope: AssistantScope,
  onStatus?: (label: string) => void,
  /** Enables the web search of sources that refuse downloads (billed on the organization's key). */
  ai?: AiClientConfig,
  /** Editable tool descriptions; the defaults of the code when omitted. */
  instructions: InstructionSet = buildInstructionSet([])
) {
  const sources = new Map<string, ReferencedSource>()
  const tools = definitions(scope, instructions)
  const agent: AiAgentTools = {
    tools,
    async execute(name, input) {
      // Only what was offered runs: the offer is where the permission is checked.
      if (!tools.some((t) => t.name === name)) return "Ferramenta indisponível para este usuário."
      const args = (input ?? {}) as Record<string, unknown>
      if (name === "search_records" && !hasPermission(scope.permissions, SEARCHABLE[text(args.entity)] ?? "", "read")) {
        return "Sem permissão para consultar esse cadastro."
      }
      onStatus?.(STATUS_LABELS[name])
      try {
        const result = await run(scope, name, args, sources, ai)
        return result.length > MAX_RESULT_CHARS && name !== "search_docs"
          ? `${result.slice(0, MAX_RESULT_CHARS)}… (cortado)`
          : result
      } catch (error) {
        console.error(`[ai-assistant] ${name} failed:`, (error as Error).message)
        return "A consulta falhou. Diga ao usuário que não foi possível consultar."
      }
    },
  }
  return { agent, sources: () => [...sources.values()] }
}
