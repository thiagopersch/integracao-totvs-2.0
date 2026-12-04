import { isValidCPF, isValidPhone, onlyDigits } from "@/lib/masks"
import { findValues, toCents } from "@/lib/tpc/response"
import type { TpcFinding, TpcInput, TpcLevel } from "@/lib/tpc/types"

export const ECOMMERCE_MODELS: Record<number, string> = {
  1: "Cielo BuyPage",
  2: "Cielo Checkout",
  5: "GetNet",
  6: "CyberSource",
  7: "Adyen",
}
const ADYEN = 7

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ")
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const finding = (level: TpcLevel, field: string, message: string): TpcFinding => ({ level, field, message })
const check = (valid: boolean, field: string, okMessage: string, errorMessage: string): TpcFinding =>
  valid ? finding("ok", field, okMessage) : finding("erro", field, errorMessage)

function validateLogin({ login, tipoIdentificacao }: TpcInput): TpcFinding {
  const value = login.trim()
  const field = "Tipo de login / Tipo identificação"
  switch (tipoIdentificacao) {
    case "0":
      return check(
        isValidCPF(value),
        field,
        "Login é um CPF válido (tipo 0).",
        "Tipo 0 (CPF), mas o login não é um CPF válido."
      )
    case "3":
      return check(
        EMAIL.test(value),
        field,
        "Login é um e-mail (tipo 3).",
        "Tipo 3 (e-mail), mas o login não é um e-mail."
      )
    case "1":
      return check(
        value !== "" && !value.includes("@"),
        field,
        "Login preenchido como RG (tipo 1).",
        "Tipo 1 (RG), mas o login está vazio ou é um e-mail."
      )
    case "2":
      return check(
        value !== "" && !value.includes("@"),
        field,
        "Login preenchido como código de usuário (tipo 2).",
        "Tipo 2 (código de usuário), mas o login está vazio ou é um e-mail."
      )
    default:
      return finding("erro", field, "Tipo de identificação deve ser 0, 1, 2 ou 3.")
  }
}

/** Checks that need no call to the portal: the data the Rubeus form would send. */
export function validateForm(input: TpcInput): TpcFinding[] {
  const b = input.buyer
  const required = (value: string, field: string) => check(value.trim() !== "", field, "Preenchido.", "Não informado.")
  const findings: TpcFinding[] = [
    validateLogin(input),
    check(
      b.nomeImpresso.trim().split(/\s+/).length >= 2,
      "Nome impresso no cartão",
      "Nome com sobrenome.",
      "Informe nome e sobrenome."
    ),
    check(isValidCPF(b.cpf), "CPF do candidato / CPF (opcional)", "CPF válido.", "CPF ausente ou inválido."),
    b.rg.trim()
      ? finding("ok", "RG do candidato", "Preenchido.")
      : finding("atencao", "RG do candidato", "Não informado."),
    check(EMAIL.test(b.email.trim()), "E-mail", "E-mail em formato válido.", "E-mail ausente ou inválido."),
    check(
      isValidPhone(b.telefone),
      "Telefone (Celular)",
      "Telefone com DDD válido.",
      "Telefone ausente ou inválido (DDD + número)."
    ),
    check(onlyDigits(b.cep).length === 8, "CEP", "CEP com 8 dígitos.", "CEP deve ter 8 dígitos."),
    required(b.cidade, "Cidade"),
    check(UFS.includes(b.uf.trim().toUpperCase()), "Estado", "UF válida.", "Informe a sigla da UF (ex.: SP)."),
    required(b.bairro, "Bairro"),
    required(b.rua, "Rua"),
    required(b.numero, "Número"),
    required(b.pais, "País do pagamento"),
  ]

  if (input.tipoIdentificacao !== "0") {
    findings.push(
      finding(
        "atencao",
        "CPF do candidato / CPF (opcional)",
        "O processo não usa login por CPF. Se esses campos estiverem ligados a “Tipo de login”, a ficha enviará e-mail, RG ou código de usuário no lugar do CPF. Confira o vínculo."
      )
    )
  }

  findings.push(
    finding(
      "atencao",
      "Número do cartão / Código de segurança",
      "Verificação manual: numa inscrição de teste, veja se continuam visíveis nos campos, no histórico, em exportações e na API da Rubeus. Se ficarem gravados, há risco de PCI DSS e LGPD."
    )
  )
  return findings
}

/** Compares one informed id with every value found under `key` in the response. */
function matchId(data: unknown, key: string, informed: string, field: string): TpcFinding {
  if (!informed.trim()) return finding("erro", field, "Não informado.")
  const values = findValues(data, key).map((v) => String(v).trim())
  if (values.length === 0) return finding("atencao", field, `“${key}” não veio na resposta; não foi possível comparar.`)
  return check(
    values.some((v) => Number(v) === Number(informed)),
    field,
    `Igual a “${key}” da resposta (${informed.trim()}).`,
    `Informado ${informed.trim()}, a resposta traz ${[...new Set(values)].join(", ")}.`
  )
}

function validateAmount(input: TpcInput, data: unknown): TpcFinding {
  const field = "Total da transação (centavos)"
  const informed = input.valorCentavos.trim()
  if (!/^\d+$/.test(informed) || Number(informed) <= 0)
    return finding("erro", field, "Informe o valor em centavos, só números (ex.: 15000 para R$ 150,00).")
  const prices = findValues(data, "PrecoProduto")
    .map(toCents)
    .filter((v): v is number => v !== null)
  if (prices.length === 0)
    return finding("atencao", field, "“PrecoProduto” não veio na resposta; não foi possível comparar.")
  return check(
    prices.includes(Number(informed)),
    field,
    "Igual a “PrecoProduto” em centavos.",
    `Informado ${informed}; “PrecoProduto” equivale a ${[...new Set(prices)].join(", ")} centavos.`
  )
}

function ecommerceModel(data: unknown): number | null {
  const [raw] = findValues(data, "ModeloECommerceCielo")
  return raw === undefined || Number.isNaN(Number(raw)) ? null : Number(raw)
}

function validateModel(model: number | null): TpcFinding {
  const field = "Modelo de e-commerce (RM)"
  if (model === null) return finding("atencao", field, "“ModeloECommerceCielo” não veio na resposta.")
  const name = ECOMMERCE_MODELS[model]
  return check(
    !!name,
    field,
    `Parametrizado: ${model} (${name}).`,
    `Valor ${model} não é um modelo conhecido (1, 2, 5, 6 ou 7). Revise a parametrização.`
  )
}

function validateInstallments(input: TpcInput, data: unknown, model: number | null): TpcFinding {
  const field = "Número de parcelas"
  const parcels = Number(input.parcelas)
  if (!Number.isInteger(parcels) || parcels < 1)
    return finding("erro", field, "Informe um número inteiro a partir de 1.")
  if (model === null) return finding("atencao", field, "Sem o modelo de e-commerce não dá para saber qual limite vale.")
  const key = model === ADYEN ? "NumeroMaximoParcelasServico" : "NumMaximoParcelas"
  const scope = model === ADYEN ? data : findValues(data, "CartaoCreditoParams")
  const max = Number(findValues(scope, key)[0])
  if (!Number.isFinite(max) || max < 1) return finding("atencao", field, `“${key}” não veio na resposta (ou é zero).`)
  return check(
    parcels <= max,
    field,
    `${parcels} de no máximo ${max}.`,
    `${parcels} parcelas, mas o máximo é ${max} (“${key}”).`
  )
}

/** Checks against the payment data returned by the portal. */
export function validatePaymentData(input: TpcInput, data: unknown): TpcFinding[] {
  const model = ecommerceModel(data)
  return [
    matchId(data, "IdBoleto", input.idBoleto, "ID do boleto"),
    matchId(data, "CodColigada", input.codcoligada, "Coligada"),
    matchId(data, "CodFilial", input.codfilial, "Filial"),
    validateAmount(input, data),
    validateModel(model),
    validateInstallments(input, data, model),
  ]
}

const ORDER: Record<TpcLevel, number> = { erro: 0, atencao: 1, ok: 2 }
export function sortFindings(findings: TpcFinding[]): TpcFinding[] {
  return [...findings].sort((a, b) => ORDER[a.level] - ORDER[b.level])
}
