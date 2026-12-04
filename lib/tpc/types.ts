/** Which payment-data query of the Processo Seletivo portal is run. */
export type TpcConsulta = "inscricao" | "matricula" | "matriculaBoleto"

/** What the Rubeus form would send, minus every card field (number, expiry, CVV, brand). */
export interface TpcBuyer {
  nomeImpresso: string
  cpf: string
  rg: string
  email: string
  telefone: string
  cep: string
  cidade: string
  uf: string
  bairro: string
  rua: string
  numero: string
  pais: string
}

export interface TpcInput {
  portalLink: string
  login: string
  senha: string
  tipoIdentificacao: string
  codcoligada: string
  codfilial: string
  idps: string
  useSsl: boolean
  consulta: TpcConsulta
  numeroInscricao: string
  idBoleto: string
  valorCentavos: string
  parcelas: string
  buyer: TpcBuyer
}

export type TpcLevel = "erro" | "atencao" | "ok"

export interface TpcFinding {
  level: TpcLevel
  /** Field name as it appears in the Rubeus form action. */
  field: string
  message: string
}

export interface TpcResult {
  /** "input": nothing was called; "login" / "consulta": where it stopped (or finished). */
  step: "input" | "login" | "consulta"
  success: boolean
  error?: string
  hint?: string
  loginStatus?: number
  consultaStatus?: number
  findings: TpcFinding[]
  /** Sanitized: no TOKEN, CPF masked. */
  loginView?: unknown
  consultaView?: unknown
  preview?: Record<string, unknown>
}
