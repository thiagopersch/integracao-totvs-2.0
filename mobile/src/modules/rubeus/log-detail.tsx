/** One log of "Análise de logs" (web log-detail-dialog): data, envio/retorno and file download. */
import * as Clipboard from "expo-clipboard"
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Banner, Button, InfoRow, Muted, Row, SectionTitle } from "@/components/ui"
import { shareText } from "@/lib/files"
import { spacing } from "@/theme/theme"

export type LogDetail = {
  id: number
  user_name: string | null
  observation: string | null
  stage_title: string | null
  step_title: string | null
  log_location_title: string | null
  updated_at: string | null
  sent: string | null
  result: string | null
  purged?: boolean
}

const isFileUrl = (value: string | null) => !!value && /^https:\/\/storage\.googleapis\.com\//.test(value.trim())

function pretty(raw: string | null) {
  const value = raw?.trim()
  if (!value) return "A consulta não retornou dados."
  try {
    let parsed: unknown = JSON.parse(value)
    if (typeof parsed === "string") parsed = JSON.parse(parsed)
    return JSON.stringify(parsed, null, 2)
  } catch {
    return value
  }
}

const SHOWN_CHARS = 4000

export function LogDetailView({ detail, logId }: { detail: LogDetail; logId: number }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const download = async (url: string, name: string) => {
    setBusy(true)
    try {
      const file = await rpcWithTimeout<{ name: string; text: string }>(90_000, "rubeus.logs.file", url, name)
      await shareText(file.text, file.name)
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  const payload = (label: string, raw: string | null, suffix: string) => {
    const name = `log-${logId}-${suffix}`
    if (isFileUrl(raw)) {
      return (
        <>
          <SectionTitle>{label}</SectionTitle>
          <Muted>Conteúdo em arquivo (link temporário).</Muted>
          <Button title="Baixar arquivo" variant="secondary" compact loading={busy} onPress={() => void download(raw!.trim(), name)} />
        </>
      )
    }
    const text = pretty(raw)
    return (
      <>
        <SectionTitle>{label}</SectionTitle>
        <Muted>{text.length > SHOWN_CHARS ? `${text.slice(0, SHOWN_CHARS)}…` : text}</Muted>
        {raw ? (
          <Row gap={spacing.sm}>
            <Button title="Copiar" variant="ghost" compact onPress={() => void Clipboard.setStringAsync(text).then(() => toast("Copiado"))} />
            <Button title="Baixar" variant="ghost" compact onPress={() => void shareText(text, `${name}.txt`)} />
          </Row>
        ) : null}
      </>
    )
  }

  return (
    <>
      <InfoRow label="Etapa">
        <Muted>{detail.stage_title || "—"}</Muted>
      </InfoRow>
      <InfoRow label="Passo">
        <Muted>{detail.step_title || "—"}</Muted>
      </InfoRow>
      <InfoRow label="Localização">
        <Muted>{detail.log_location_title || "—"}</Muted>
      </InfoRow>
      <InfoRow label="Usuário">
        <Muted>{detail.user_name || "—"}</Muted>
      </InfoRow>
      <InfoRow label="Observação">
        <Muted>{detail.observation || "—"}</Muted>
      </InfoRow>
      {detail.purged ? <Banner tone="warning" message="O conteúdo salvo foi removido após o período de retenção." /> : null}
      {payload("Envio (sent)", detail.sent, "envio")}
      {payload("Retorno (result)", detail.result, "retorno")}
    </>
  )
}
