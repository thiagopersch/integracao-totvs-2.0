/** Public company data by CNPJ (BrasilAPI). Only the number leaves the system. */
export interface CompanyData {
  name: string
  legalName: string
  email: string
  phone: string
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

export function toCompanyData(payload: Record<string, unknown>): CompanyData {
  const legalName = text(payload.razao_social)
  const digits = text(payload.ddd_telefone_1).replace(/\D/g, "")
  return {
    legalName,
    name: text(payload.nome_fantasia) || legalName,
    email: text(payload.email).toLowerCase(),
    phone: digits.length >= 10 ? `(${digits.slice(0, 2)}) ${digits.slice(2, -4)}-${digits.slice(-4)}` : "",
  }
}
