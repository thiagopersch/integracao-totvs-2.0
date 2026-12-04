import { describe, expect, it } from "vitest"
import { buildPaymentPreview, keyPaths, maskLogin, sanitize, toCents } from "@/lib/tpc/response"
import type { TpcInput } from "@/lib/tpc/types"
import { validateForm, validatePaymentData } from "@/lib/tpc/validation"

// 529.982.247-25 is a synthetic CPF with valid check digits.
const input: TpcInput = {
  portalLink: "https://portal.example/FrameHTML",
  login: "52998224725",
  senha: "x",
  tipoIdentificacao: "0",
  codcoligada: "1",
  codfilial: "2",
  idps: "35",
  useSsl: true,
  consulta: "matricula",
  numeroInscricao: "10",
  idBoleto: "777",
  valorCentavos: "15050",
  parcelas: "3",
  buyer: {
    nomeImpresso: "Maria Teste",
    cpf: "529.982.247-25",
    rg: "123",
    email: "maria@example.com",
    telefone: "(11) 91234-5678",
    cep: "01001-000",
    cidade: "São Paulo",
    uf: "sp",
    bairro: "Sé",
    rua: "Praça da Sé",
    numero: "1",
    pais: "Brasil",
  },
}

const data = {
  data: {
    Boletos: [{ IdBoleto: 777, CodColigada: 1, CodFilial: 2, PrecoProduto: 150.5 }],
    NumeroMaximoParcelasServico: 2,
    CartaoCreditoParams: { ModeloECommerceCielo: 2, NumMaximoParcelas: 6 },
  },
}

const levels = (list: ReturnType<typeof validatePaymentData>) => list.map((f) => f.level)

describe("validateForm", () => {
  it("accepts a complete form, leaving only the manual card-storage warning", () => {
    const findings = validateForm(input)
    expect(findings.filter((f) => f.level === "erro")).toEqual([])
    expect(findings.filter((f) => f.level === "atencao")).toHaveLength(1)
  })

  it("flags login incompatible with its type and warns about CPF bound to the login", () => {
    const findings = validateForm({
      ...input,
      tipoIdentificacao: "3",
      buyer: { ...input.buyer, cpf: "maria@example.com" },
    })
    expect(findings.filter((f) => f.level === "erro").map((f) => f.field)).toEqual([
      "Tipo de login / Tipo identificação",
      "CPF do candidato / CPF (opcional)",
    ])
    expect(findings.some((f) => f.level === "atencao" && f.field.startsWith("CPF"))).toBe(true)
  })

  it("requires surname, phone, CEP and UF", () => {
    const buyer = { ...input.buyer, nomeImpresso: "Maria", telefone: "123", cep: "1", uf: "XX" }
    expect(validateForm({ ...input, buyer }).filter((f) => f.level === "erro")).toHaveLength(4)
  })
})

describe("validatePaymentData", () => {
  it("is all ok when the response matches", () => {
    expect(levels(validatePaymentData(input, data))).toEqual(["ok", "ok", "ok", "ok", "ok", "ok"])
  })

  it("reports errors for different ids, amount and installments", () => {
    const wrong = { ...input, idBoleto: "1", codfilial: "9", valorCentavos: "150", parcelas: "7" }
    expect(levels(validatePaymentData(wrong, data))).toEqual(["erro", "ok", "erro", "erro", "ok", "erro"])
  })

  it("uses NumeroMaximoParcelasServico for Adyen", () => {
    const adyen = { data: { ...data.data, CartaoCreditoParams: { ModeloECommerceCielo: 7, NumMaximoParcelas: 6 } } }
    expect(validatePaymentData(input, adyen)[5].level).toBe("erro")
  })

  it("never says ok for a field that did not come in the response", () => {
    expect(levels(validatePaymentData(input, {}))).toEqual([
      "atencao",
      "atencao",
      "atencao",
      "atencao",
      "atencao",
      "atencao",
    ])
  })
})

describe("sensitive data", () => {
  it("removes tokens and masks CPF at any depth", () => {
    const view = JSON.stringify(
      sanitize({ data: { TOKEN: "abc123", CPF: "52998224725", Msg: "CPF 529.982.247-25 inválido" } })
    )
    expect(view).not.toContain("abc123")
    expect(view).not.toContain("52998224725")
    expect(view).not.toContain("529.982.247-25")
  })

  it("logs key names only and masks the login", () => {
    expect(keyPaths({ a: [{ b: "segredo" }] })).toEqual(["a", "a[].b"])
    expect(maskLogin("52998224725")).toBe("***.982.247-**")
    expect(maskLogin("maria@example.com")).toBe("ma***@example.com")
  })

  it("previews the payment body with markers instead of card data", () => {
    const preview = buildPaymentPreview(input, "u1")
    expect(preview.NumeroCartao).toBe("<NUMERO_CARTAO>")
    expect(preview.CodSeguracaCartao).toBe("<CODIGO_SEGURANCA>")
    expect(preview.CPFComprador).toBe("***.982.247-**")
  })

  it("converts reais to cents", () => {
    expect([toCents(150.5), toCents("1.234,50"), toCents("99.90"), toCents("abc")]).toEqual([15050, 123450, 9990, null])
  })
})
