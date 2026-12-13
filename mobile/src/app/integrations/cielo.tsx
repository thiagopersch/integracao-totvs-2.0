/** Teste de transação Cielo (web integrations/cielo). Card data lives only while the screen is open. */
import { Stack } from "expo-router"
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { Banner, Button, Card, Muted, Screen, SectionTitle, SwitchRow, TextField } from "@/components/ui"

const options = (values: string[]) => values.map((v) => ({ id: v, name: v }))

const initial = {
  environment: "sandbox",
  merchantId: "",
  merchantKey: "",
  merchantOrderId: "",
  amount: "",
  currency: "BRL",
  country: "BRA",
  installments: "1",
  interest: "ByMerchant",
  softDescriptor: "",
  capture: true,
  authenticate: false,
  recurrent: false,
  cardNumber: "",
  holder: "",
  expirationDate: "",
  securityCode: "",
  brand: "Visa",
  saveCard: false,
  customerName: "",
  customerIdentity: "",
  customerIdentityType: "",
  customerEmail: "",
  customerBirthdate: "",
  addressStreet: "",
  addressNumber: "",
  addressComplement: "",
  addressZipCode: "",
  addressCity: "",
  addressState: "",
  addressCountry: "BRA",
}
type Form = typeof initial
type TextKey = { [K in keyof Form]: Form[K] extends string ? K : never }[keyof Form]

export default function CieloScreen() {
  const [form, setForm] = useState<Form>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [response, setResponse] = useState<string | null>(null)
  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }))
  const field = (key: TextKey, label: string, props: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <TextField label={label} value={form[key]} onChangeText={(v) => patch({ [key]: v })} autoCorrect={false} {...props} />
  )

  const send = async () => {
    setBusy(true)
    setError(null)
    setResponse(null)
    try {
      const res = await rpcWithTimeout<{ response: unknown }>(90_000, "cielo.test", {
        ...form,
        amount: Number(form.amount.replace(/\./g, "").replace(",", ".")) || 0,
        installments: Number(form.installments) || 1,
      })
      setResponse(JSON.stringify(res.response, null, 2))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const missing = !form.merchantId || !form.merchantKey || !form.merchantOrderId || !form.amount || !form.cardNumber

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Cielo" }} />
      <Card>
        <SectionTitle>Estabelecimento</SectionTitle>
        <PickerField label="Ambiente" options={[{ id: "sandbox", name: "Sandbox" }, { id: "production", name: "Produção" }]} value={[form.environment]} onChange={(v) => v[0] && patch({ environment: v[0] })} />
        {form.environment === "production" ? <Banner tone="warning" message="Produção: a cobrança é real." /> : null}
        {field("merchantId", "MerchantId", { autoCapitalize: "none" })}
        {field("merchantKey", "MerchantKey", { autoCapitalize: "none", secureTextEntry: true })}
      </Card>
      <Card>
        <SectionTitle>Pagamento</SectionTitle>
        {field("merchantOrderId", "Número do pedido")}
        {field("amount", "Valor (R$)", { keyboardType: "decimal-pad" })}
        {field("installments", "Parcelas", { keyboardType: "number-pad" })}
        <PickerField label="Juros" options={options(["ByMerchant", "ByIssuer"])} value={[form.interest]} onChange={(v) => v[0] && patch({ interest: v[0] })} />
        {field("currency", "Moeda")}
        {field("country", "País")}
        {field("softDescriptor", "Nome na fatura")}
        <SwitchRow label="Capturar" value={form.capture} onChange={(capture) => patch({ capture })} />
        <SwitchRow label="Autenticar" value={form.authenticate} onChange={(authenticate) => patch({ authenticate })} />
        <SwitchRow label="Recorrente" value={form.recurrent} onChange={(recurrent) => patch({ recurrent })} />
      </Card>
      <Card>
        <SectionTitle>Cartão</SectionTitle>
        {field("cardNumber", "Número do cartão", { keyboardType: "number-pad" })}
        {field("holder", "Nome impresso")}
        {field("expirationDate", "Validade (MM/AAAA)", { keyboardType: "numbers-and-punctuation" })}
        {field("securityCode", "CVV", { keyboardType: "number-pad", secureTextEntry: true })}
        <PickerField label="Bandeira" options={options(["Visa", "Master", "Amex", "Elo", "Aura", "JCB", "Diners", "Discover"])} value={[form.brand]} onChange={(v) => v[0] && patch({ brand: v[0] })} />
        <SwitchRow label="Salvar cartão (token)" value={form.saveCard} onChange={(saveCard) => patch({ saveCard })} />
      </Card>
      <Card>
        <SectionTitle>Cliente (opcional)</SectionTitle>
        {field("customerName", "Nome")}
        <PickerField label="Tipo de documento" clearable options={options(["CPF", "CNPJ"])} value={form.customerIdentityType ? [form.customerIdentityType] : []} onChange={(v) => patch({ customerIdentityType: v[0] ?? "" })} />
        {field("customerIdentity", "Documento", { keyboardType: "number-pad" })}
        {field("customerEmail", "E-mail", { keyboardType: "email-address", autoCapitalize: "none" })}
        {field("customerBirthdate", "Nascimento (AAAA-MM-DD)")}
        {field("addressStreet", "Rua")}
        {field("addressNumber", "Número")}
        {field("addressComplement", "Complemento")}
        {field("addressZipCode", "CEP", { keyboardType: "number-pad" })}
        {field("addressCity", "Cidade")}
        {field("addressState", "UF", { autoCapitalize: "characters" })}
        {field("addressCountry", "País do endereço")}
      </Card>
      <Button title="Testar transação" loading={busy} disabled={missing} onPress={() => void send()} />
      <Button title="Limpar" variant="ghost" onPress={() => { setForm(initial); setResponse(null); setError(null) }} />
      {error ? <Banner tone="error" message={error} /> : null}
      {response ? (
        <Card>
          <SectionTitle>Resposta da Cielo</SectionTitle>
          <Muted>{response}</Muted>
        </Card>
      ) : null}
    </Screen>
  )
}
