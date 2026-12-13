/** The web's notification dialog (components/shared/notification-detail-dialog.tsx) as a sheet. */
import { router, type Href } from "expo-router"
import { Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import type { AppNotification } from "@/api/types"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Badge, Body, Button, Card, InfoRow, Muted, ProgressBar, Row } from "@/components/ui"
import { formatDateTime, formatNumber } from "@/lib/format"
import { usageColor } from "@/lib/labels"
import { routeForHref } from "@/lib/nav"
import { openWebPage } from "@/lib/web-flow"
import { font, spacing, useTheme } from "@/theme/theme"

type Change = { field: string; from?: unknown; to?: unknown }

type Data = {
  href?: string
  demandId?: string
  projectId?: string
  integration?: string
  changes?: Change[]
  sourceLabel?: string
  errorMessage?: string
  clientName?: string
  tbcName?: string
  method?: string
  wsName?: string
  url?: string
  entityType?: "dataserver" | "process"
  entityName?: string
  threshold?: number
  percent?: number
  usedHours?: number
  contractedHours?: number
  baseHours?: number
  extraHours?: number
  periodLabel?: string
}

function formatValue(value: unknown): string {
  if (value === undefined) return "—"
  if (value === null) return "vazio"
  if (typeof value === "boolean") return value ? "sim" : "não"
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

export function NotificationDetail({
  notification,
  onClose,
}: {
  notification: AppNotification | null
  onClose: () => void
}) {
  return (
    <SheetModal visible={!!notification} title="Notificação" onClose={onClose}>
      {notification ? <Content notification={notification} onClose={onClose} /> : null}
    </SheetModal>
  )
}

function Content({ notification, onClose }: { notification: AppNotification; onClose: () => void }) {
  const { colors } = useTheme()
  const toast = useToast()
  const data = (notification.data ?? {}) as Data
  const labels = notification.labels
  const hours = (value: number) => `${formatNumber(value, 1)}h`

  const fields: [string, string | undefined | null][] = [
    ["Data", formatDateTime(notification.createdAt)],
    ["Módulo", labels?.entity],
    ["Ação", labels?.action],
    ["Cliente", data.clientName],
    ["Origem", data.sourceLabel],
    ["TBC", data.tbcName],
    ["Método SOAP", data.method ? `${data.method}${data.wsName ? ` (${data.wsName})` : ""}` : null],
    [data.entityType === "process" ? "Processo executado" : "Dataserver executado", data.entityName],
    ["URL", data.url],
    ["Mês de referência", data.periodLabel],
    ["Integração", data.integration],
    ["Status", notification.readAt ? `Lida em ${formatDateTime(notification.readAt)}` : "Não lida"],
  ]

  const hasRecord = !!(data.href || data.demandId || data.projectId)

  const openRecord = () => {
    onClose()
    const target: Href | null = data.demandId
      ? (`/demand/${data.demandId}` as Href)
      : data.projectId
        ? (`/projects/${data.projectId}` as Href)
        : routeForHref(data.href ?? "")
    if (target) router.push(target)
    else if (data.href) openWebPage(data.href).catch((e) => toast(errorMessage(e), "error"))
  }

  return (
    <View style={{ gap: spacing.md }}>
      <Text style={[font.heading, { color: colors.text }]}>{notification.title}</Text>
      {labels?.category ? (
        <Row gap={spacing.sm}>
          <Badge label={labels.category} color={colors.primary} />
        </Row>
      ) : null}

      <Card>
        {fields.map(([label, value]) =>
          value ? (
            <InfoRow key={label} label={label}>
              {value}
            </InfoRow>
          ) : null
        )}
        {data.percent !== undefined && data.usedHours !== undefined && data.contractedHours !== undefined ? (
          <View style={{ gap: 4, paddingVertical: 6 }}>
            <Muted>Consumo{data.threshold ? ` (limite de ${data.threshold}%)` : ""}</Muted>
            <ProgressBar value={data.percent} color={usageColor(data.percent)} />
            <Muted>
              {hours(data.usedHours)} de {hours(data.contractedHours)} · {formatNumber(data.percent, 1)}%
              {data.extraHours ? ` · base ${hours(data.baseHours ?? 0)} + ${hours(data.extraHours)} extras` : ""}
            </Muted>
          </View>
        ) : null}
      </Card>

      <Card>
        {labels?.errorKind ? (
          <Row gap={spacing.sm}>
            <Muted>Tipo de erro</Muted>
            <Badge label={labels.errorKind} color={colors.error} />
          </Row>
        ) : (
          <Muted>Mensagem</Muted>
        )}
        <Body selectable style={labels?.errorKind ? { color: colors.error } : undefined}>
          {(labels?.errorKind ? data.errorMessage : null) || notification.body || "—"}
        </Body>
      </Card>

      {data.changes?.length ? (
        <Card>
          <Muted>O que mudou</Muted>
          {data.changes.map((change) => (
            <View key={change.field} style={{ gap: 2, paddingVertical: 4 }}>
              <Text style={[font.small, { color: colors.text, fontWeight: "600" }]}>{change.field}</Text>
              <Body selectable>
                {"from" in change ? (
                  <Text style={{ color: colors.muted, textDecorationLine: "line-through" }}>
                    {formatValue(change.from)}
                  </Text>
                ) : null}
                {"from" in change && "to" in change ? " → " : null}
                {"to" in change ? formatValue(change.to) : null}
              </Body>
            </View>
          ))}
        </Card>
      ) : null}

      {hasRecord ? <Button title="Ver registro" icon="open-outline" variant="secondary" onPress={openRecord} /> : null}
    </View>
  )
}
