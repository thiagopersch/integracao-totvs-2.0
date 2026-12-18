/** Shapes the CRM Rubeus screens work with — normalized from the CRM's loose JSON (client-safe). */

export interface CrmContact {
  id: string
  nome: string
  nomeSocial: string | null
  codigo: string | null
  cpf: string | null
  cnpj: string | null
  email: string | null
  telefone: string | null
  origem: string | null
  nascimento: string | null
  mesclada: boolean
}

/** A value that can be the contact's main one (e-mail, phone). */
export interface CrmValue {
  value: string
  principal: boolean
}

export interface CrmCustomField {
  nome: string
  valor: string
  /** Name of the field type in the CRM ("Texto", "Data", "Lógico"…), when it comes. */
  tipo?: string | null
  /** Where the CRM keeps it: "1" contact, "2" registro de processo. */
  local?: string | null
}

export interface CrmContactDetail extends CrmContact {
  /** "session" = the CRM's own contact screen (complete); "public" = the public API (basic data). */
  source: "session" | "public"
  emails: CrmValue[]
  phones: CrmValue[]
  origens: { id: string; titulo: string }[]
  tiposPessoas: string[]
  naturezaJuridica: string | null
  sexo: string | null
  estadoCivil: string | null
  cor: string | null
  grauInstrucao: string | null
  profissao: string | null
  escolaOrigem: string | null
  anoFormacao: string | null
  nacionalidade: string | null
  naturalidade: string | null
  aluno: boolean | null
  exAluno: boolean | null
  canhoto: boolean | null
  naoPermitirComunicacao: boolean | null
  deficiencias: string[]
  tags: string[]
  endereco: string | null
  numero: string | null
  bairro: string | null
  cep: string | null
  cidade: string | null
  basesLegais: string[]
  assinaturas: string[]
  camposPersonalizados: CrmCustomField[]
}

/** A process of the CRM the connected account can see (with its stages). */
export interface CrmProcess {
  id: string
  nome: string
}

export interface CrmOpportunity {
  id: string
  curso: string | null
  processoId: string | null
  processo: string | null
  etapa: string | null
  status: string | null
  origem: string | null
  processoSeletivo: string | null
  unidade: string | null
  localOferta: string | null
  modalidade: string | null
  nivelEnsino: string | null
  responsavel: string | null
  momento: string | null
  minutosEtapa: number | null
}

export interface CrmEvent {
  id: string
  momento: string | null
  tipo: string | null
  /** The event type's code ("EMAIL_AUTOMATICO"…), when it has one. */
  codTipo: string | null
  /** HTML or plain text exactly as the CRM wrote it — only ever shown through the content formatter. */
  descricao: string | null
  origem: string | null
  usuario: string | null
  /** The registro (opportunity) the event belongs to, when it does. */
  registroId: string | null
  tituloPagina: string | null
  linkPagina: string | null
  /** The CRM kept the raw call behind this event (`Evento/dadosLogChamada`). */
  temLog: boolean
}

/** The raw call behind an event: what the CRM received and what it answered, both already masked. */
export interface CrmEventLog {
  momento: string | null
  received: string | null
  result: string | null
}

export interface CrmRegistroField {
  key: string
  label: string
  value: string
  kind: "text" | "moment" | "date"
}

/** Everything the CRM knows about one registro (opportunity), for the detail dialog. */
export interface CrmRegistroDetail {
  id: string
  fields: CrmRegistroField[]
  contexto: { label: string; value: string }[]
  customFields: CrmCustomField[]
  people: { nome: string; tipo: string | null; principal: boolean; emails: CrmValue[]; phones: CrmValue[] }[]
  history: { momento: string | null; responsavel: string | null; usuario: string | null; persona: string | null }[]
}

export type CrmSearchMode = "SEARCH" | "CONTACT" | "EVENTS" | "OPPORTUNITY" | "REQUEST"
