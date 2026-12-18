import { formatMinutes } from "./format"
import { maskJson, maskSecrets } from "./format-content"
import type { CrmContact, CrmContactDetail, CrmCustomField, CrmEvent, CrmEventLog, CrmOpportunity, CrmProcess, CrmRegistroDetail, CrmRegistroField, CrmValue } from "./types"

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
  if (Array.isArray(v)) return v.map(str).filter(Boolean).join(", ") || null
  const o = obj(v)
  return str(o.titulo ?? o.nome ?? o.email ?? o.telefone ?? o.base ?? o.assinaturaMontada)
}

/** The CRM sends flags as "1"/"0", numbers, booleans or null. null/"" stay unknown. */
function flag(v: unknown): boolean | null {
  if (v === null || v === undefined || v === "" || v === false) return v === false ? false : null
  return v === true || v === 1 || v === "1"
}

/** `false` is how the CRM says "empty list". */
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter((x): x is string => !!x) : [])

/** `{principal: "a@b", secundarios: false | [{email}…]}` → the main value first, then the others. */
function valueList(container: unknown, flatFallback: string | null, secondaryKeys: string[]): CrmValue[] {
  const o = obj(container)
  const main = str(o.principal) ?? flatFallback
  const others = secondaryKeys.length ? arr(o.secundarios) : []
  const out: CrmValue[] = main ? [{ value: main, principal: true }] : []
  for (const item of others) {
    const value = str(item)
    if (value && !out.some((x) => x.value === value)) out.push({ value, principal: flag(obj(item).principal) === true && !main })
  }
  return out
}

function customFields(v: unknown): CrmCustomField[] {
  return arr(v)
    .map(obj)
    .map((c) => {
      const tipo = str(c.tipoNome)
      let valor = str(c.valor) ?? ""
      if (tipo === "Lógico" && valor) valor = valor === "1" ? "Sim" : valor === "0" ? "Não" : valor
      return { nome: str(c.nome) ?? "", valor, tipo, local: str(c.tipoLocal) }
    })
    .filter((c) => c.nome)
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

/** Full contact from the object that carries `nome`, `emails`, `telefones`, `origens`… (either API). */
function contactFromDados(raw: unknown, source: "session" | "public"): CrmContactDetail | null {
  const o = obj(Array.isArray(raw) ? raw[0] : raw)
  const base = normalizeContact(o)
  if (!base.id) return null
  return {
    ...base,
    source,
    emails: valueList(o.emails, base.email, ["secundarios"]),
    phones: valueList(o.telefones, base.telefone, ["secundarios"]),
    origens: arr(o.origens)
      .map(obj)
      .map((x) => ({ id: str(x.id) ?? "", titulo: str(x.titulo ?? x.nome) ?? "" }))
      .filter((x) => x.titulo),
    tiposPessoas: list(o.tiposPessoas),
    naturezaJuridica: first(o, ["naturezaJuridicaNome"]),
    sexo: first(o, ["sexoNome"]),
    estadoCivil: first(o, ["estadoCivilNome"]),
    cor: first(o, ["corNome"]),
    grauInstrucao: first(o, ["grauInstrucaoNome"]),
    profissao: first(o, ["profissao"]),
    escolaOrigem: first(o, ["escolaOrigem"]),
    anoFormacao: first(o, ["anoFormacao"]),
    nacionalidade: first(o, ["nomeNacionalidade", "nacionalidade"]),
    naturalidade: first(o, ["naturalidade"]),
    aluno: flag(o.aluno),
    exAluno: flag(o.exaluno),
    canhoto: flag(o.canhoto),
    naoPermitirComunicacao: flag(o.naoPermitirComunicacao),
    deficiencias: list(o.deficiencias),
    tags: list(o.tags),
    endereco: first(o, ["endereco"]),
    numero: first(o, ["numero"]),
    bairro: first(o, ["bairro"]),
    cep: first(o, ["cep"]),
    cidade: first(o, ["cidadeNome"]),
    basesLegais: list(o.basesLegais),
    assinaturas: list(o.assinaturas),
    camposPersonalizados: customFields(o.camposPersonalizados),
  }
}

/** `Contato/dadosPessoa` (public API). */
export function normalizeContactDetail(body: unknown): CrmContactDetail | null {
  return contactFromDados(unwrapDados(body), "public")
}

export interface CrmContactScreen {
  contact: CrmContactDetail
  opportunities: CrmOpportunity[]
  /** Processes the connected Rubeus account can see — null when the CRM did not say. */
  processes: CrmProcess[] | null
}

/** `Navegacao/Tela/5/2/?id=` (the CRM's own contact screen): contact, opportunities and visible processes in one answer. */
export function normalizeContactScreen(body: unknown): CrmContactScreen | null {
  const root = obj(body)
  if (root.success === false) return null
  const person = obj(root.dadosPessoa)
  const dados = obj(person.dados ?? root.dados ?? person)
  const contact = contactFromDados(dados, "session")
  if (!contact) return null
  const processList = dados.processos ?? root.processos
  const processes = Array.isArray(processList)
    ? processList.map(obj).map((p) => ({ id: str(p.id) ?? "", nome: str(p.nome) ?? "" })).filter((p) => p.id)
    : null
  const opportunities = arr(dados.oportunidades ?? root.oportunidades).map(normalizeOpportunity).filter((o) => o.id)
  return { contact, opportunities, processes }
}

export function normalizeOpportunity(raw: unknown): CrmOpportunity {
  const o = obj(raw)
  const minutos = Number(o.minutosEtapa)
  return {
    id: first(o, ["id"]) ?? "",
    curso: first(o, ["cursoTitulo", "cursoNome", "ofertaCursoNome"]),
    processoId: first(o, ["processo"]),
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
    codTipo: first(o, ["codTipo"]),
    descricao: first(o, ["descricao", "descricaoEvento", "texto"]),
    origem: first(o, ["origemNome", "canalNome"]),
    usuario: first(o, ["usuarioNome", "usuarioCriacaoNome", "responsavelNome"]),
    registroId: first(o, ["oportunidade", "registro"]),
    tituloPagina: first(o, ["tituloPagina"]),
    linkPagina: first(o, ["linkPagina"]),
    temLog: first(o, ["logChamada"]) !== null,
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

/**
 * The events of `Pessoa/listarEventos`: a list at `dados` where an item is an event or a group
 * (`agrupado: 1`, page views) with its events inside `eventos` — groups are flattened.
 */
export function normalizeEvents(body: unknown): CrmEvent[] {
  const dados = unwrapDados(body)
  const o = obj(dados)
  const list = Array.isArray(dados) ? dados : arr(o.eventos ?? o.lista ?? o.registros ?? o.historico)
  const flat = list.flatMap((item) => {
    const inner = obj(item).eventos
    return Array.isArray(inner) ? inner : [item]
  })
  return sortEventsAscending(flat.map(normalizeEvent).filter((e) => e.id || e.momento || e.descricao))
}

/** `Evento/dadosLogChamada`: `dados.dados` and `dados.resultado` are JSON inside strings. Never throws. */
export function normalizeEventLog(body: unknown): CrmEventLog | null {
  const root = obj(body)
  if (root.success === false) return null
  const d = obj(root.dados ?? unwrapDados(body))
  const side = (v: unknown): string | null => {
    if (v === null || v === undefined || v === "") return null
    let parsed: unknown = v
    if (typeof v === "string") {
      try {
        parsed = JSON.parse(v)
      } catch {
        return maskSecrets(v)
      }
    }
    return JSON.stringify(maskJson(parsed), null, 2)
  }
  const received = side(d.dados)
  const result = side(d.resultado)
  if (!received && !result) return null
  return { momento: str(d.momento), received, result }
}

/* ----------------------------- registro (Oportunidade/dados) ----------------------------- */

const REGISTRO_FIELDS: [key: string, label: string, kind?: CrmRegistroField["kind"]][] = [
  ["id", "Identificador"],
  ["codigoExterno", "Código externo"],
  ["processoNome", "Processo"],
  ["personaNome", "Fluxo (persona)"],
  ["etapaNome", "Etapa"],
  ["statusNome", "Status"],
  ["razaoOportunidadeNome", "Razão da oportunidade"],
  ["objecaoNome", "Objeção"],
  ["observacaoPerda", "Observação da perda"],
  ["concorrenteNome", "Concorrente"],
  ["origemNome", "Origem"],
  ["modalidadeNome", "Modalidade"],
  ["nivelEnsinoNome", "Nível de ensino"],
  ["codNivelEnsino", "Código do nível de ensino"],
  ["ofertaCursoNome", "Oferta de curso"],
  ["cursoNome", "Curso"],
  ["processoSeletivoNome", "Processo seletivo"],
  ["localOfertaNome", "Local de oferta"],
  ["unidadeNome", "Unidade"],
  ["responsavelNome", "Responsável"],
  ["responsavelEmail", "E-mail do responsável"],
  ["usuarioNome", "Usuário"],
  ["valor", "Valor"],
  ["probabilidade", "Probabilidade"],
  ["notaEnem", "Nota do ENEM"],
  ["formaIngresso", "Forma de ingresso"],
  ["compareceuAtividade", "Compareceu à atividade"],
  ["dataProva", "Data da prova", "date"],
  ["vagasMinimas", "Vagas mínimas"],
  ["vagasMaximas", "Vagas máximas"],
  ["statusOportunidadeVisaoPositivo", "Rótulo de ganho"],
  ["statusOportunidadeVisaoNegativo", "Rótulo de perda"],
  ["momentoCriacao", "Criado em", "moment"],
  ["momentoAlteracaoStatus", "Status alterado em", "moment"],
  ["momentoUltimoGanho", "Último ganho em", "moment"],
  ["momentoUltimaPerda", "Última perda em", "moment"],
]

const CONTEXT_LABELS: [string, string][] = [
  ["contextoItem", "Item"],
  ["contextoSubItem", "Subitem"],
  ["contextoCategoria", "Categoria"],
  ["contextoNivel", "Nível"],
  ["contextoLocal", "Local"],
  ["contextoProcesso", "Processo"],
]

/** `Oportunidade/dados` (session) or `Registro/dados` (public): every field of one registro, labeled. */
export function normalizeRegistro(body: unknown): CrmRegistroDetail | null {
  const dados = obj(unwrapDados(body) ?? obj(body).dados)
  const id = str(dados.id)
  if (!id) return null
  const fields: CrmRegistroField[] = REGISTRO_FIELDS.map(([key, label, kind]) => ({ key, label, value: str(dados[key]) ?? "", kind: kind ?? "text" }))
  const minutes = Number(dados.minutosEtapa)
  fields.splice(5, 0, { key: "minutosEtapa", label: "Na mesma etapa há", value: formatMinutes(Number.isFinite(minutes) ? minutes : null) ?? "", kind: "text" })
  const context = obj(dados.contexto)
  return {
    id,
    fields,
    contexto: CONTEXT_LABELS.map(([key, label]) => ({ label, value: str(context[key]) ?? "" })).filter((c) => c.value),
    // The contact's own custom fields (local "1") live on the contact tab; here only the registro's.
    customFields: customFields(dados.camposPersonalizados).filter((c) => c.local !== "1"),
    people: arr(dados.pessoas)
      .map(obj)
      .map((p) => ({
        nome: str(p.nome) ?? "",
        tipo: str(p.tipoNome),
        principal: flag(p.principal) === true,
        emails: valueList({ principal: null, secundarios: p.emails }, null, ["secundarios"]).map((e, i) => ({ ...e, principal: flag(arr(p.emails).map(obj)[i]?.principal) === true })),
        phones: valueList({ principal: null, secundarios: p.telefones }, null, ["secundarios"]).map((e, i) => ({ ...e, principal: flag(arr(p.telefones).map(obj)[i]?.principal) === true })),
      }))
      .filter((p) => p.nome),
    history: arr(dados.historico)
      .map(obj)
      .map((h) => ({ momento: str(h.momento), responsavel: str(h.responsavelNome), usuario: str(h.usuarioNome), persona: str(h.personaNome) })),
  }
}
