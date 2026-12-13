/** TPC TOTVS — Pagamento com Cartão (web integrations/tpc). Read-only: nothing is paid. */
import { Stack } from "expo-router"
import { useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { Badge, Banner, Button, Card, Muted, Row, Screen, SectionTitle, SkeletonList, TextField } from "@/components/ui"
import { AccessFields, initialAccess, JsonBlock, type Access } from "@/modules/tp/shared"
import { spacing } from "@/theme/theme"

const TIPOS = [
  { id: "0", name: "0 — CPF" },
  { id: "1", name: "1 — RG" },
  { id: "2", name: "2 — Código de usuário" },
  { id: "3", name: "3 — E-mail" },
]
const CONSULTAS = [
  { id: "inscricao", name: "Taxa de inscrição" },
  { id: "matricula", name: "Matrícula" },
  { id: "matriculaBoleto", name: "Matrícula por boleto" },
]
const BUYER_FIELDS = [
  ["nomeImpresso", "Nome impresso no cartão"],
  ["cpf", "CPF do candidato"],
  ["rg", "RG do candidato"],
  ["email", "E-mail"],
  ["telefone", "Telefone (Celular)"],
  ["cep", "CEP"],
  ["cidade", "Cidade"],
  ["uf", "Estado (UF)"],
  ["bairro", "Bairro"],
  ["rua", "Rua"],
  ["numero", "Número"],
  ["pais", "País do pagamento"],
] as const

type Buyer = Record<(typeof BUYER_FIELDS)[number][0], string>
type Form = Access & { consulta: string; numeroInscricao: string; idBoleto: string; valorCentavos: string; parcelas: string; buyer: Buyer }
type Result = {
  success: boolean
  error?: string
  hint?: string
  loginStatus?: number
  consultaStatus?: number
  findings: { level: "erro" | "atencao" | "ok"; field: string; message: string }[]
  consultaView?: unknown
  loginView?: unknown
  preview?: unknown
}

const LEVELS = {
  erro: { label: "Erro", color: "#ef4444" },
  atencao: { label: "Atenção", color: "#f59e0b" },
  ok: { label: "OK", color: "#22c55e" },
}

const initialForm: Form = {
  ...initialAccess,
  consulta: "matricula",
  numeroInscricao: "",
  idBoleto: "",
  valorCentavos: "",
  parcelas: "1",
  buyer: Object.fromEntries(BUYER_FIELDS.map(([key]) => [key, key === "pais" ? "Brasil" : ""])) as Buyer,
}

export default function TpcScreen() {
  const [form, setForm] = useState<Form>(initialForm)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))

  const submit = async () => {
    setLoading(true)
    setResult(null)
    try {
      const response = await rpcWithTimeout<{ result: Result }>(180_000, "tpc.consult", form)
      setResult(response.result)
      if (!response.result.success) Alert.alert("TPC", response.result.error ?? "Não foi possível consultar")
    } catch (e) {
      Alert.alert("TPC", errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  const text = (key: "numeroInscricao" | "idBoleto" | "valorCentavos" | "parcelas", label: string, placeholder?: string) => (
    <TextField label={label} value={form[key]} placeholder={placeholder} keyboardType="number-pad" onChangeText={(v) => set({ [key]: v })} />
  )
  const count = (level: keyof typeof LEVELS) => result?.findings.filter((f) => f.level === level).length ?? 0

  return (
    <Screen>
      <Stack.Screen options={{ title: "TPC TOTVS" }} />
      <Muted>Faz o login no portal e lê os dados de pagamento para achar erros antes da ficha Rubeus. Somente consulta: nenhum pagamento é feito e nenhum dado de cartão é pedido.</Muted>
      <SectionTitle>Dados de acesso</SectionTitle>
      <PickerField label="Tipo de identificação" options={TIPOS} value={[form.tipoIdentificacao]} onChange={(ids) => set({ tipoIdentificacao: ids[0] ?? "0" })} />
      <AccessFields form={form} onChange={set} />
      <SectionTitle>Consulta</SectionTitle>
      <PickerField label="Dados a consultar" options={CONSULTAS} value={[form.consulta]} onChange={(ids) => set({ consulta: ids[0] ?? "matricula" })} />
      {text("numeroInscricao", "Número da inscrição")}
      {text("idBoleto", "ID do boleto")}
      {text("valorCentavos", "Total da transação (centavos)", "15000 = R$ 150,00")}
      {text("parcelas", "Número de parcelas")}
      <SectionTitle>Dados que a ficha enviaria</SectionTitle>
      {BUYER_FIELDS.map(([key, label]) => (
        <TextField key={key} label={label} value={form.buyer[key]} autoComplete="off" autoCorrect={false} onChangeText={(v) => set({ buyer: { ...form.buyer, [key]: v } })} />
      ))}
      <Button title="Validar integração" icon="shield-checkmark-outline" loading={loading} onPress={() => void submit()} />

      {loading ? <SkeletonList height={80} /> : null}
      {result ? (
        <>
          <Card style={{ gap: spacing.sm }}>
            <SectionTitle>Validações</SectionTitle>
            <Row wrap gap={spacing.sm}>
              {result.loginStatus !== undefined ? <Badge label={`Login HTTP ${result.loginStatus}`} color="#64748b" /> : null}
              {result.consultaStatus !== undefined ? <Badge label={`Consulta HTTP ${result.consultaStatus}`} color="#64748b" /> : null}
              <Badge label={`${count("erro")} erro(s)`} color={count("erro") ? "#ef4444" : "#64748b"} />
              <Badge label={`${count("atencao")} atenção`} color="#f59e0b" />
              <Badge label={`${count("ok")} OK`} color="#22c55e" />
            </Row>
            {result.error ? <Banner tone="error" message={[result.error, result.hint, result.success ? "" : "Sem os dados de pagamento, só os campos da ficha foram validados."].filter(Boolean).join("\n")} /> : null}
            {result.findings.map((f, i) => (
              <Row key={`${f.field}-${i}`} wrap gap={spacing.sm}>
                <Badge label={LEVELS[f.level].label} color={LEVELS[f.level].color} />
                <Muted>
                  {f.field}: {f.message}
                </Muted>
              </Row>
            ))}
          </Card>
          {result.consultaView !== undefined ? <JsonBlock title="Dados de pagamento (JSON sanitizado)" value={result.consultaView} /> : null}
          {result.loginView !== undefined ? <JsonBlock title="Login (JSON sanitizado)" value={result.loginView} /> : null}
          {result.preview ? <JsonBlock title="Prévia do corpo do pagamento (não é enviado)" value={result.preview} /> : null}
        </>
      ) : null}
    </Screen>
  )
}
