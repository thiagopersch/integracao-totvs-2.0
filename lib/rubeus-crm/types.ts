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

export interface CrmContactDetail extends CrmContact {
  emailsSecundarios: string[]
  telefonesSecundarios: string[]
  endereco: string | null
  cidade: string | null
  tags: string[]
  origens: string[]
  camposPersonalizados: { nome: string; valor: string }[]
}

export interface CrmOpportunity {
  id: string
  curso: string | null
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
  descricao: string | null
  origem: string | null
  usuario: string | null
}

export type CrmSearchMode = "SEARCH" | "CONTACT" | "EVENTS" | "OPPORTUNITY" | "REQUEST"
