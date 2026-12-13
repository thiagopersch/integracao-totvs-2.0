/** Time limit and retries of one integration (web components/settings/integration-card). */
import { useState } from "react"

import { useRpc } from "@/api/rpc"
import { Badge, Button, Card, Muted, SectionTitle, TextField } from "@/components/ui"
import { Loaded, useAct } from "@/modules/integrations/shared"

type Values = { timeoutMs: number; maxRetries: number; retryDelayMs: number }
type Data = {
  row: Values & { integration: string; customized: boolean; defaults: Values }
  info: { label: string; description: string }
  retryable: boolean
}

const seconds = (ms: number) => String(Math.round(ms / 100) / 10)

export function IntegrationCard({ integration }: { integration: string }) {
  const query = useRpc<Data>("settings.integration", [integration])
  return (
    <Loaded query={query}>
      {(data) => <Form key={`${integration}-${query.dataUpdatedAt}`} data={data} refresh={() => void query.refetch()} />}
    </Loaded>
  )
}

function Form({ data: { row, info, retryable }, refresh }: { data: Data; refresh: () => void }) {
  const [timeoutSeconds, setTimeoutSeconds] = useState(seconds(row.timeoutMs))
  const [maxRetries, setMaxRetries] = useState(String(row.maxRetries))
  const [retryDelaySeconds, setRetryDelaySeconds] = useState(seconds(row.retryDelayMs))
  const act = useAct(refresh)
  return (
    <Card>
      <SectionTitle>{info.label}</SectionTitle>
      <Muted>{info.description}</Muted>
      <Badge label={row.customized ? "Personalizado" : "Padrão"} color={row.customized ? "#3b82f6" : "#6b7280"} />
      <TextField label="Tempo limite (s)" value={timeoutSeconds} onChangeText={setTimeoutSeconds} keyboardType="decimal-pad" />
      {retryable ? (
        <>
          <TextField label="Tentativas" value={maxRetries} onChangeText={setMaxRetries} keyboardType="number-pad" />
          <TextField label="Intervalo (s)" value={retryDelaySeconds} onChangeText={setRetryDelaySeconds} keyboardType="decimal-pad" />
        </>
      ) : null}
      <Muted>
        Padrão: {seconds(row.defaults.timeoutMs)} s
        {retryable ? `, ${row.defaults.maxRetries} tentativas a cada ${seconds(row.defaults.retryDelayMs)} s` : ""}.
      </Muted>
      <Button
        title="Salvar"
        onPress={() =>
          void act("settings.saveIntegration", [{ integration: row.integration, timeoutSeconds, maxRetries, retryDelaySeconds }], `${info.label}: configuração salva`)
        }
      />
      {row.customized ? (
        <Button title="Restaurar padrão" variant="ghost" onPress={() => void act("settings.resetIntegration", [row.integration], `${info.label}: padrões restaurados`)} />
      ) : null}
    </Card>
  )
}
