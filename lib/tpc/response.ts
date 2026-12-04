import { onlyDigits, parseDecimal } from "@/lib/masks"
import type { TpcInput } from "@/lib/tpc/types"

/**
 * The response shape of DadosPagCartao* was never confirmed with a real call, so keys are searched
 * case-insensitively at any depth. A key that isn't found must surface as "atenção", never "ok".
 */
export function findValues(data: unknown, key: string): unknown[] {
  const wanted = key.toLowerCase()
  const found: unknown[] = []
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== "object") return
    for (const [name, value] of Object.entries(node)) {
      if (name.toLowerCase() === wanted && value !== null && value !== undefined && value !== "") found.push(value)
      walk(value)
    }
  }
  walk(data)
  return found
}

/** "1.234,50", "1234.50" or 1234.5 (reais) → 123450. Null when it isn't a number. */
export function toCents(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null
  if (typeof value !== "string" || !/^\s*\d[\d.,]*\s*$/.test(value)) return null
  const reais = value.includes(",") ? parseDecimal(value.trim()) : Number(value.trim())
  return Number.isFinite(reais) ? Math.round(reais * 100) : null
}

export function maskCpf(value: string): string {
  const digits = onlyDigits(value)
  return digits.length === 11 ? `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**` : "***"
}

/** The login may be a CPF, RG, user code or e-mail: never write it whole. */
export function maskLogin(login: string): string {
  const value = login.trim()
  if (!value) return ""
  if (value.includes("@")) return `${value.slice(0, 2)}***@${value.split("@").pop()}`
  if (onlyDigits(value).length === 11) return maskCpf(value)
  return `${value.slice(0, 2)}***`
}

const SECRET_KEY =
  /token|senha|password|secret|apikey|merchantkey|clientkey|chave|authorization|cardnumber|numerocartao|securitycode|seguranca|segurancacartao|cvv|validadecartao/i

/** Copy of a response safe to show: secrets removed and CPFs masked, at any depth. */
export function sanitize(data: unknown, key = ""): unknown {
  if (SECRET_KEY.test(key)) return "***"
  if (Array.isArray(data)) return data.map((item) => sanitize(item, key))
  if (data && typeof data === "object") {
    return Object.fromEntries(Object.entries(data).map(([name, value]) => [name, sanitize(value, name)]))
  }
  if (/cpf/i.test(key) && (typeof data === "string" || typeof data === "number") && data !== "") {
    return maskCpf(String(data).padStart(11, "0"))
  }
  if (typeof data === "string") return maskCpfsInText(data)
  return data
}

/** Masks CPFs embedded in free text (API messages) and bare 11-digit values. */
export function maskCpfsInText(text: string): string {
  return text.replace(/(?<!\d)(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)/g, (match) => maskCpf(match))
}

/** Only the key paths of a response — what goes to ApiLog, never the values. */
export function keyPaths(data: unknown): string[] {
  const paths = new Set<string>()
  const walk = (node: unknown, prefix: string) => {
    if (Array.isArray(node)) return node.forEach((item) => walk(item, `${prefix}[]`))
    if (!node || typeof node !== "object") return
    for (const [name, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${name}` : name
      paths.add(path)
      walk(value, path)
    }
  }
  walk(data, "")
  return [...paths].slice(0, 200)
}

/** Body the portal would POST to PagamentoCartao (Adyen), with markers instead of card data. */
export function buildPaymentPreview(input: TpcInput, codUsuario?: string): Record<string, unknown> {
  const b = input.buyer
  const cents = onlyDigits(input.valorCentavos)
  const semVinculo = "<SEM VÍNCULO NA FICHA>"
  return {
    CodColigada: Number(input.codcoligada),
    BoletosLan: [
      {
        IdBoleto: input.idBoleto ? Number(input.idBoleto) : "<IDBOLETO>",
        ValorPago: cents ? Number(cents) / 100 : "<VALOR>",
      },
    ],
    Valor: cents,
    NumParcelas: input.parcelas,
    CanalPagamento: "Web",
    Tipo: "Credito",
    NomeImpressoCartao: b.nomeImpresso,
    NumeroCartao: "<NUMERO_CARTAO>",
    MesValidadeCartao: "<MES_VALIDADE>",
    AnoValidadeCartao: "<ANO_VALIDADE>",
    CodSeguracaCartao: "<CODIGO_SEGURANCA>",
    PrimNomeComprador: semVinculo,
    UltNomeComprador: semVinculo,
    CPFComprador: b.cpf ? maskCpf(b.cpf) : "",
    Passaporte: semVinculo,
    EmailComprador: b.email,
    TelefoneComprador: b.telefone,
    EnderecoComprador: b.rua,
    NumeroComprador: b.numero,
    ComplEnderecoComprador: "",
    BairroComprador: b.bairro,
    CidadeComprador: b.cidade,
    UFComprador: b.uf.toUpperCase(),
    CEPComprador: b.cep,
    PaisComprador: b.pais,
    NomeProduto: input.consulta === "inscricao" ? "Taxa de inscrição" : "Taxa de matrícula",
    SalvarCartao: semVinculo,
    CodUsuario: codUsuario ?? "<CODUSUARIO>",
    SessaoId: "<SESSAO_DO_PORTAL>",
    IP: "<IP_DO_CANDIDATO>",
    CamposAntifraude: "<ANTIFRAUDE_DO_PORTAL>",
  }
}
