"use client"

import { useState } from "react"
import { CreditCard, Loader2 } from "lucide-react"
import { testTpcPayment } from "@/actions/integrations/tpc"
import { TpcResult } from "@/components/integrations/tpc-result"
import { CollapsibleCardHeader } from "@/components/shared/collapsible-card-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { RecentTests, useRecentTests } from "@/components/integrations/recent-tests"
import { toast } from "@/lib/toast"
import type { TpcBuyer, TpcInput, TpcResult as TpcResultData } from "@/lib/tpc/types"

const initialBuyer: TpcBuyer = {
  nomeImpresso: "",
  cpf: "",
  rg: "",
  email: "",
  telefone: "",
  cep: "",
  cidade: "",
  uf: "",
  bairro: "",
  rua: "",
  numero: "",
  pais: "Brasil",
}

const initialForm: TpcInput = {
  portalLink: "",
  login: "",
  senha: "",
  tipoIdentificacao: "0",
  codcoligada: "1",
  codfilial: "1",
  idps: "",
  useSsl: true,
  consulta: "matricula",
  numeroInscricao: "",
  idBoleto: "",
  valorCentavos: "",
  parcelas: "1",
  buyer: initialBuyer,
}

const TIPOS = [
  { value: "0", label: "0 — CPF" },
  { value: "1", label: "1 — RG" },
  { value: "2", label: "2 — Código de usuário" },
  { value: "3", label: "3 — E-mail" },
]

const CONSULTAS = [
  { value: "inscricao", label: "Taxa de inscrição" },
  { value: "matricula", label: "Matrícula" },
  { value: "matriculaBoleto", label: "Matrícula por boleto" },
]

const BUYER_FIELDS: Array<{ key: keyof TpcBuyer; label: string }> = [
  { key: "nomeImpresso", label: "Nome impresso no cartão" },
  { key: "cpf", label: "CPF do candidato" },
  { key: "rg", label: "RG do candidato" },
  { key: "email", label: "E-mail" },
  { key: "telefone", label: "Telefone (Celular)" },
  { key: "cep", label: "CEP" },
  { key: "cidade", label: "Cidade" },
  { key: "uf", label: "Estado (UF)" },
  { key: "bairro", label: "Bairro" },
  { key: "rua", label: "Rua" },
  { key: "numero", label: "Número" },
  { key: "pais", label: "País do pagamento" },
]

type TextKey =
  | "portalLink"
  | "login"
  | "codcoligada"
  | "codfilial"
  | "idps"
  | "numeroInscricao"
  | "idBoleto"
  | "valorCentavos"
  | "parcelas"

export default function TpcIntegrationPage() {
  const [form, setForm] = useState<TpcInput>(initialForm)
  const recent = useRecentTests<TpcInput>("tpc", ["portalLink", "tipoIdentificacao", "codcoligada", "codfilial", "idps", "useSsl", "consulta", "idBoleto", "valorCentavos", "parcelas"])
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<TpcResultData | null>(null)
  const [sections, setSections] = useState({ access: true, query: true, buyer: true })

  function toggle(key: keyof typeof sections) {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  function update<K extends keyof TpcInput>(key: K, value: TpcInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const trimmedLink = form.portalLink.trim().replace(/\/+$/, "")

  function textField(key: TextKey, label: string, props: React.ComponentProps<typeof Input> = {}) {
    return (
      <Field>
        <FieldLabel htmlFor={key}>{label}</FieldLabel>
        <Input id={key} autoComplete="off" value={form[key]} onChange={(e) => update(key, e.target.value)} {...props} />
      </Field>
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    recent.remember(form)
    setLoading(true)
    setResult(null)
    try {
      const res = await testTpcPayment(form)
      setResult(res)
      if (!res.success) toast.error(res.error ?? "Não foi possível consultar")
      else if (res.findings.some((f) => f.level === "erro")) toast.error("Consulta feita, mas há erros de validação")
      else toast.success("Consulta feita sem erros de validação")
    } catch {
      toast.error("Não foi possível consultar")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
          <CreditCard className="h-5 w-5 shrink-0" /> TPC TOTVS — Pagamento com Cartão
        </h1>
        <p className="text-sm text-muted-foreground">
          Faz o login no portal e lê os dados de pagamento para achar erros antes da ficha Rubeus. Somente consulta:
          nenhum pagamento é feito e nenhum dado de cartão é pedido.
        </p>
      </div>

      <RecentTests items={recent.items} onClear={recent.clear} onApply={(values) => setForm((current) => ({ ...current, ...(values as Partial<TpcInput>) }))} />

      <form onSubmit={handleSubmit} className="space-y-4">
        <Card>
          <CollapsibleCardHeader
            title="Dados de acesso"
            open={sections.access}
            onToggle={() => toggle("access")}
            controlsId="tpc-access"
            summary={trimmedLink}
          />
          <CardContent id="tpc-access" hidden={!sections.access} className="space-y-4">
            {textField("portalLink", "Link do portal do aluno", {
              placeholder: "https://meuportal.exemplo.edu.br/FrameHTML",
            })}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="tipoIdentificacao">Tipo de identificação</FieldLabel>
                <Select
                  items={TIPOS}
                  value={form.tipoIdentificacao}
                  onValueChange={(v) => update("tipoIdentificacao", v)}
                >
                  <SelectTrigger id="tipoIdentificacao" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {textField("login", "Login")}
              <Field>
                <FieldLabel htmlFor="senha">Senha</FieldLabel>
                <PasswordInput
                  id="senha"
                  autoComplete="new-password"
                  value={form.senha}
                  onChange={(v) => update("senha", v)}
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {textField("codcoligada", "Código Coligada", { type: "number" })}
              {textField("codfilial", "Código Filial", { type: "number" })}
              {textField("idps", "IDPS", { type: "number" })}
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="useSsl" checked={form.useSsl} onCheckedChange={(v) => update("useSsl", v === true)} />
              <Label htmlFor="useSsl">Usar certificado SSL</Label>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CollapsibleCardHeader
            title="Consulta"
            open={sections.query}
            onToggle={() => toggle("query")}
            controlsId="tpc-query"
          />
          <CardContent id="tpc-query" hidden={!sections.query} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="consulta">Dados a consultar</FieldLabel>
                <Select items={CONSULTAS} value={form.consulta} onValueChange={(v) => update("consulta", v)}>
                  <SelectTrigger id="consulta" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONSULTAS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {textField("numeroInscricao", "Número da inscrição", { type: "number" })}
              {textField("idBoleto", "ID do boleto", { type: "number" })}
              {textField("valorCentavos", "Total da transação (centavos)", {
                inputMode: "numeric",
                placeholder: "15000 = R$ 150,00",
              })}
              {textField("parcelas", "Número de parcelas", { type: "number" })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CollapsibleCardHeader
            title="Dados que a ficha enviaria"
            open={sections.buyer}
            onToggle={() => toggle("buyer")}
            controlsId="tpc-buyer"
          />
          <CardContent id="tpc-buyer" hidden={!sections.buyer}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {BUYER_FIELDS.map(({ key, label }) => (
                <Field key={key}>
                  <FieldLabel htmlFor={`buyer-${key}`}>{label}</FieldLabel>
                  <Input
                    id={`buyer-${key}`}
                    autoComplete="off"
                    value={form.buyer[key]}
                    onChange={(e) => update("buyer", { ...form.buyer, [key]: e.target.value })}
                  />
                </Field>
              ))}
            </div>
          </CardContent>
        </Card>

        <Button type="submit" disabled={loading} className="w-full md:w-auto">
          {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
          Validar integração
        </Button>
      </form>

      {loading ? (
        <div role="status" aria-label="Carregando">
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : (
        result && <TpcResult result={result} />
      )}
    </div>
  )
}
