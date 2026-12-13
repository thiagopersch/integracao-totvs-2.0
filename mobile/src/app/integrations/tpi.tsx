/** TPI TOTVS — Pagamento Instantâneo (web integrations/tpi). */
import * as Clipboard from "expo-clipboard"
import { Stack } from "expo-router"
import { useState } from "react"
import { Alert, Image, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Badge, Banner, Button, Card, InfoRow, Muted, Row, Screen, SectionTitle, TextField } from "@/components/ui"
import { shareText } from "@/lib/files"
import { AccessFields, initialAccess, JsonBlock, type Access } from "@/modules/tp/shared"
import { spacing } from "@/theme/theme"

type Pix = Record<string, unknown>
type LoginData = { LOGADOSUCESSO?: boolean; NOME?: string; CODUSUARIOPS?: string | number }
type Login = { success: boolean; httpStatus?: number; data?: { data?: LoginData }; error?: string }
type PixResult = { success: boolean; step?: string; error?: string; login: Login; pix?: { httpStatus?: number; data?: Pix; error?: string } }

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "boolean" ? (v ? "Sim" : "Não") : String(v))
const money = (v: unknown) => (typeof v === "number" ? brl.format(v) : show(v))

/** Truncates the base64 QR image so the raw JSON stays readable. */
const sanitize = (value: unknown) =>
  JSON.stringify(value, (key, v) => (key === "QrCode" && typeof v === "string" && v.length > 80 ? `${v.slice(0, 60)}… (${v.length} caracteres)` : v), 2) ?? ""

export default function TpiScreen() {
  const [form, setForm] = useState<Access & { idBoleto: string; valor: string }>({ ...initialAccess, idBoleto: "", valor: "" })
  const [busy, setBusy] = useState<"login" | "pix" | null>(null)
  const [login, setLogin] = useState<Login | null>(null)
  const [pix, setPix] = useState<PixResult | null>(null)
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const link = form.portalLink.trim().replace(/\/+$/, "")
  const complete = [form.portalLink, form.login, form.senha, form.tipoIdentificacao, form.codcoligada, form.codfilial, form.idps].every(Boolean)
  const valor = Number(form.valor.replace(/\./g, "").replace(",", "."))

  const testLogin = async () => {
    if (!complete) return Alert.alert("TPI", "Preencha todos os campos obrigatórios")
    setBusy("login")
    setLogin(null)
    setPix(null)
    try {
      const { idBoleto: _b, valor: _v, ...access } = form
      const { result } = await rpcWithTimeout<{ result: Login }>(120_000, "tpi.login", access)
      setLogin(result)
      if (!result.success) Alert.alert("TPI", result.error || "Erro ao testar conexão")
      else if (!result.data?.data?.LOGADOSUCESSO) Alert.alert("TPI", "A API respondeu, mas o login não teve sucesso")
    } catch (e) {
      Alert.alert("TPI", errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const generatePix = async () => {
    if (!complete) return Alert.alert("TPI", "Preencha todos os campos obrigatórios")
    if (!form.idBoleto || !valor) return Alert.alert("TPI", "Informe o ID do boleto e o valor para gerar o PIX")
    setBusy("pix")
    setLogin(null)
    setPix(null)
    try {
      const { result } = await rpcWithTimeout<{ result: PixResult }>(180_000, "tpi.pix", { ...form, valor: String(valor) })
      setPix(result)
      if (!(result.success && result.pix?.data?.CodReturno === 1)) {
        Alert.alert(
          "PIX",
          result.success ? show(result.pix?.data?.Mensagem ?? "A API respondeu, mas o PIX não foi gerado") : `${result.step === "login" ? "Login" : "PIX"}: ${result.error ?? "falhou"}`
        )
      }
    } catch (e) {
      Alert.alert("PIX", errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const shownLogin = pix?.login ?? login
  const person = shownLogin?.data?.data
  return (
    <Screen>
      <Stack.Screen options={{ title: "TPI TOTVS" }} />
      <Muted>Testa a conexão com o portal do aluno do cliente (login TOTVS Processo Seletivo) antes de configurar a integração.</Muted>
      <AccessFields form={form} onChange={set} />
      <TextField label="Tipo de Identificação" value={form.tipoIdentificacao} keyboardType="number-pad" onChangeText={(tipoIdentificacao) => set({ tipoIdentificacao })} />
      <TextField label="ID do Boleto" value={form.idBoleto} placeholder="Necessário para gerar o PIX" keyboardType="number-pad" onChangeText={(idBoleto) => set({ idBoleto })} />
      <TextField label="Valor (R$)" value={form.valor} keyboardType="decimal-pad" placeholder="0,00" onChangeText={(v) => set({ valor: v })} />
      {link ? (
        <>
          <Muted>Endpoint de login: {link}/RM/API/TOTVSProcessoSeletivo/Login</Muted>
          <Muted>Endpoint do PIX: {link}/RM/API/TOTVSProcessoSeletivo/Financeiro/v1/DadosPagamentoPix</Muted>
        </>
      ) : null}
      <Button title="Testar Conexão" icon="flash-outline" loading={busy === "login"} disabled={!!busy} onPress={() => void testLogin()} />
      <Button title="Login + Gerar PIX" icon="qr-code-outline" variant="secondary" loading={busy === "pix"} disabled={!!busy} onPress={() => void generatePix()} />

      {shownLogin ? (
        <Card style={{ gap: spacing.sm }}>
          <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
            <SectionTitle>Login</SectionTitle>
            <Badge label={person?.LOGADOSUCESSO ? "Login com sucesso" : "Login sem sucesso"} color={person?.LOGADOSUCESSO ? "#22c55e" : "#ef4444"} />
          </Row>
          {shownLogin.httpStatus !== undefined ? <InfoRow label="HTTP">{String(shownLogin.httpStatus)}</InfoRow> : null}
          {shownLogin.error ? <Banner tone="error" message={shownLogin.error} /> : null}
          {person?.NOME ? <InfoRow label="Nome">{person.NOME}</InfoRow> : null}
          {person?.CODUSUARIOPS !== undefined ? <InfoRow label="Cód. usuário PS">{String(person.CODUSUARIOPS)}</InfoRow> : null}
        </Card>
      ) : null}
      {pix?.pix?.data && typeof pix.pix.data === "object" ? <PixCard data={pix.pix.data} httpStatus={pix.pix.httpStatus} /> : null}
      {pix?.step === "pix" && pix.error && !pix.pix?.data ? <Banner tone="error" message={pix.error} /> : null}
      {pix ? <JsonBlock title="JSON das respostas" value={sanitize({ login: pix.login.data, pix: pix.pix?.data ?? pix.pix?.error })} /> : null}
      {login ? <JsonBlock open title="Resposta" value={login.success ? login.data : (login.error ?? "")} /> : null}
    </Screen>
  )
}

function PixCard({ data, httpStatus }: { data: Pix; httpStatus?: number }) {
  const toast = useToast()
  const image = typeof data.QrCode === "string" && data.QrCode.startsWith("data:image/") ? data.QrCode : null
  const code = typeof data.QrCodeTexto === "string" ? data.QrCodeTexto : ""
  const ok = data.CodReturno === 1
  const boletos = Array.isArray(data.BoletosLan) ? (data.BoletosLan as Pix[]) : []
  const rows: [string, string][] = [
    ["Valor", money(data.Valor)],
    ["Carteira", show(data.IdCarteira)],
    ["ID Transação", show(data.IdTrasancao)],
    ["Data de expiração", show(data.DataExpiracao)],
    ["Coligada / Filial", `${show(data.CodColigada)} / ${show(data.CodFilial)}`],
    ["Status", show(data.Status)],
    ["Status da transação", show(data.StatusTransacao)],
    ["Data da operação", show(data.DataOperacao)],
    ["Data do pagamento", show(data.DataPagamento)],
    ["NSU", show(data.NSU)],
    ["ID Processo", show(data.IdProcesso)],
    ["Canal de pagamento", show(data.CanalPagamento)],
    ["Código de retorno", show(data.CodReturno)],
    ["Mensagem", show(data.Mensagem)],
    ["Valida CNAB PIX", show(data.ValidaCNABPix)],
    ["Internal ID", show(data.InternalId)],
  ]
  return (
    <Card style={{ gap: spacing.sm }}>
      <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
        <SectionTitle>Pagamento PIX</SectionTitle>
        <Badge label={ok ? "PIX gerado" : "PIX não gerado"} color={ok ? "#22c55e" : "#ef4444"} />
      </Row>
      {httpStatus !== undefined ? <InfoRow label="HTTP">{String(httpStatus)}</InfoRow> : null}
      {image ? (
        <View style={{ alignItems: "center" }}>
          <Image source={{ uri: image }} style={{ width: 220, height: 220 }} accessibilityLabel="QR Code PIX" />
        </View>
      ) : (
        <Muted>QR Code indisponível</Muted>
      )}
      {code ? (
        <>
          <Muted>PIX copia e cola</Muted>
          <Muted>{code}</Muted>
          <Row gap={spacing.sm}>
            <Button title="Copiar" icon="copy-outline" variant="secondary" compact onPress={() => void Clipboard.setStringAsync(code).then(() => toast("Código PIX copiado."))} />
            <Button title="Compartilhar" icon="share-outline" variant="secondary" compact onPress={() => void shareText(code, "pix.txt")} />
          </Row>
        </>
      ) : null}
      {typeof data.Link === "string" && data.Link && data.Link !== code ? <Muted>Link: {data.Link}</Muted> : null}
      {rows.map(([label, value]) => (
        <InfoRow key={label} label={label}>
          {value}
        </InfoRow>
      ))}
      <SectionTitle>Boletos / Lançamentos</SectionTitle>
      {!boletos.length ? <Muted>Nenhum boleto retornado.</Muted> : null}
      {boletos.map((b, i) => (
        <Muted key={i}>
          Coligada {show(b.CodColigada)} · Boleto {show(b.IdBoleto)} · Lançamento {show(b.IdLan)} · Pago {money(b.ValorPago)}
        </Muted>
      ))}
    </Card>
  )
}
