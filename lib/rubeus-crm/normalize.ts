import type { CrmContact, CrmContactDetail, CrmEvent, CrmOpportunity } from "./types"

/**
 * The CRM answers with loose JSON: numbers as strings, `null` everywhere, envelopes that change per
 * method (`dados`, `resultado.dados`) and — for its own internal endpoints — shapes the docs don't
 * describe. Everything here is tolerant: it picks the first known key and never throws.
 */

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** Text of a value, or null when it is empty. Objects with a `titulo`/`nome` read as those. */
function str(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (typeof v === "string") return v.trim() || null
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  const o = obj(v)
  return str(o.titulo ?? o.nome ?? o.email ?? o.telefone)
}
const first = (o: Json, keys: string[]): string | null => {
  for (const key of keys) {
    const value = str(o[key])
    if (value) return value
  }
  return null
}

/** The `dados` array/object of any envelope. */
export function unwrapDados(body: unknown): unknown {
  const root = obj(body)
  const inner = root.resultado !== undefined ? obj(root.resultado) : root
  return inner.dados ?? inner.data ?? null
}

export function normalizeContact(raw: unknown): CrmContact {
  const o = obj(raw)
  const emails = obj(o.emails)
  const telefones = obj(o.telefones)
  return {
    id: first(o, ["id"]) ?? "",
    nome: first(o, ["nome"]) ?? "(sem nome)",
    nomeSocial: first(o, ["nomeSocial", "nome_social"]),
    codigo: first(o, ["codigo"]),
    cpf: first(o, ["cpf"]),
    cnpj: first(o, ["cnpj"]),
    email: str(emails.principal) ?? first(o, ["email", "emailPrincipal"]),
    telefone: str(telefones.principal) ?? first(o, ["telefone", "telefonePrincipal"]),
    origem: first(o, ["origemNome"]),
    nascimento: first(o, ["datanascimento", "dataNascimento"]),
    mesclada: str(o.mesclada) === "1",
  }
}

export function normalizeContacts(body: unknown): CrmContact[] {
  const dados = unwrapDados(body)
  const list = Array.isArray(dados) ? dados : dados ? [dados] : []
  return list.map(normalizeContact).filter((c) => c.id)
}

export function normalizeContactDetail(body: unknown): CrmContactDetail | null {
  const dados = unwrapDados(body)
  const o = obj(Array.isArray(dados) ? dados[0] : dados)
  const base = normalizeContact(o)
  if (!base.id) return null
  const emails = obj(o.emails)
  const telefones = obj(o.telefones)
  return {
    ...base,
    emailsSecundarios: arr(emails.secundarios).map(str).filter((v): v is string => !!v),
    telefonesSecundarios: arr(telefones.secundarios).map(str).filter((v): v is string => !!v),
    endereco: [first(o, ["endereco"]), first(o, ["numero"]), first(o, ["bairro"])].filter(Boolean).join(", ") || null,
    cidade: first(o, ["cidadeNome"]),
    tags: arr(o.tags).map(str).filter((v): v is string => !!v),
    origens: arr(o.origens).map(str).filter((v): v is string => !!v),
    camposPersonalizados: arr(o.camposPersonalizados)
      .map(obj)
      .map((c) => ({ nome: str(c.nome) ?? "", valor: str(c.valor) ?? "" }))
      .filter((c) => c.nome && c.valor),
  }
}

export function normalizeOpportunity(raw: unknown): CrmOpportunity {
  const o = obj(raw)
  const minutos = Number(o.minutosEtapa)
  return {
    id: first(o, ["id"]) ?? "",
    curso: first(o, ["cursoTitulo", "cursoNome", "ofertaCursoNome"]),
    processo: first(o, ["processoNome"]),
    etapa: first(o, ["etapaNome"]),
    status: first(o, ["statusNome"]),
    origem: first(o, ["origemNome"]),
    processoSeletivo: first(o, ["processoSeletivoNome"]),
    unidade: first(o, ["unidadeNome"]),
    localOferta: first(o, ["localOfertaNome"]),
    modalidade: first(o, ["modalidadeNome"]),
    nivelEnsino: first(o, ["nivelEnsinoNome"]),
    responsavel: first(o, ["responsavelNome"]),
    momento: first(o, ["momento"]),
    minutosEtapa: Number.isFinite(minutos) ? minutos : null,
  }
}

export function normalizeOpportunities(body: unknown): CrmOpportunity[] {
  const dados = unwrapDados(body)
  return arr(dados).map(normalizeOpportunity).filter((o) => o.id)
}

export function normalizeEvent(raw: unknown): CrmEvent {
  const o = obj(raw)
  return {
    id: first(o, ["id", "eventoId"]) ?? "",
    momento: first(o, ["momento", "data", "criadoEm", "dataEvento"]),
    tipo: first(o, ["tipoNome", "tipoEvento", "titulo", "tipo", "nome"]),
    descricao: first(o, ["descricao", "descricaoEvento", "texto"]),
    origem: first(o, ["origemNome", "canalNome"]),
    usuario: first(o, ["usuarioNome", "usuarioCriacaoNome", "responsavelNome"]),
  }
}

/** Oldest first by `momento`; events without a valid date go last, keeping their original order. */
export function sortEventsAscending(events: CrmEvent[]): CrmEvent[] {
  const time = (e: CrmEvent) => {
    const t = e.momento ? Date.parse(e.momento.replace(" ", "T")) : NaN
    return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t
  }
  return events
    .map((event, index) => ({ event, index, t: time(event) }))
    .sort((a, b) => (a.t === b.t ? a.index - b.index : a.t < b.t ? -1 : 1))
    .map((x) => x.event)
}

/** The events list of `Pessoa/listarEventos` (array at `dados`, `dados.eventos`, `dados.lista`…). */
export function normalizeEvents(body: unknown): CrmEvent[] {
  const dados = unwrapDados(body)
  const o = obj(dados)
  const list = Array.isArray(dados) ? dados : arr(o.eventos ?? o.lista ?? o.registros ?? o.historico)
  return sortEventsAscending(list.map(normalizeEvent).filter((e) => e.id || e.momento || e.descricao))
}
