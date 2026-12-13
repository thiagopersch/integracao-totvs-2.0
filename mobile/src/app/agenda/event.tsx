/**
 * One event (web event-detail-dialog.tsx): details, guests, the linked client, my answer, edit and
 * delete (with the series and e-mail questions).
 */
import { Ionicons } from "@expo/vector-icons"
import { Stack, router, useLocalSearchParams } from "expo-router"
import { useState, type ReactNode } from "react"
import { Linking, Text, View } from "react-native"

import { useRpc, useRpcMutation } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Button, Card, Chip, ErrorState, Muted, Row, Screen, SkeletonList, SwitchRow } from "@/components/ui"
import { ChangeOptions, type ChangeRequest } from "@/modules/agenda/change-options"
import {
  EVENT_TYPE_LABELS,
  RESPONSE_LABELS,
  eventTitle,
  type ClientOption,
  type EventDetail,
  type ResponseStatus,
} from "@/modules/agenda/shared"
import { font, spacing, useTheme, type Colors } from "@/theme/theme"

const ANSWERS = [
  { response: "accepted", label: "Aceitar" },
  { response: "tentative", label: "Talvez" },
  { response: "declined", label: "Recusar" },
] as const

const RESPONSE_ICONS: Record<ResponseStatus, [keyof typeof Ionicons.glyphMap, keyof Colors]> = {
  accepted: ["checkmark-circle", "success"],
  declined: ["close-circle", "error"],
  tentative: ["help-circle", "warning"],
  needsAction: ["ellipse-outline", "subtle"],
}

export default function AgendaEventScreen() {
  const { colors } = useTheme()
  const toast = useToast()
  const params = useLocalSearchParams<{
    calendarId: string
    eventId: string
    zone: string
    calendarName?: string
    own?: string
  }>()
  const ref = { calendarId: params.calendarId, eventId: params.eventId }
  const detail = useRpc<EventDetail>("agenda.event", [ref, params.zone], { retry: false, staleTime: 0 })
  const status = useRpc<{ can: { update: boolean; delete: boolean; clients: boolean } }>("agenda.status")
  const can = status.data?.can
  const clients = useRpc<ClientOption[]>("agenda.clientOptions", [], {
    enabled: !!can?.clients && !!can.update,
  })
  const respond = useRpcMutation("agenda.respond")
  const setClient = useRpcMutation("agenda.setClient")
  const remove = useRpcMutation("agenda.delete")
  const [ask, setAsk] = useState<ChangeRequest | null>(null)
  const [wholeSeries, setWholeSeries] = useState(false)
  const busy = respond.isPending || setClient.isPending || remove.isPending

  const fail = (error: Error) => {
    toast(error.message, "error")
    void detail.refetch()
  }

  if (detail.isPending) {
    return (
      <Screen>
        <SkeletonList count={4} height={72} />
      </Screen>
    )
  }
  if (detail.isError) {
    return (
      <Screen>
        <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />
      </Screen>
    )
  }

  const data = detail.data
  const event = data.event
  const guests = event.attendees

  const answer = (response: (typeof ANSWERS)[number]["response"]) =>
    respond.mutate([{ ...ref, scope: data.recurring && wholeSeries ? "all" : "this", response }, params.zone], {
      onSuccess: () => toast("Resposta enviada"),
      onError: fail,
    })

  const askDelete = () =>
    setAsk({
      kind: "delete",
      recurring: data.recurring,
      allowThis: true,
      guests: guests.some((g) => !g.self),
      confirm: (scope, sendUpdates) =>
        remove.mutate([{ ...ref, etag: event.etag, scope, sendUpdates }, params.zone], {
          onSuccess: () => {
            setAsk(null)
            toast("Evento excluído")
            router.back()
          },
          onError: (error) => {
            setAsk(null)
            fail(error)
          },
        }),
    })

  const linkClient = (clientId: string | null) =>
    setClient.mutate([{ ...ref, clientId }], {
      onSuccess: () => toast(clientId ? "Cliente ligado" : "Cliente removido"),
      onError: fail,
    })

  return (
    <>
      <Stack.Screen options={{ title: "Evento" }} />
      <Screen refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()}>
        <View style={{ gap: 4 }}>
          <Text style={[font.title, { color: colors.text }]}>{eventTitle(event)}</Text>
          <Muted>
            {event.labels.when}
            {params.calendarName ? ` · ${params.calendarName}` : ""}
            {event.eventType !== "default" ? ` · ${EVENT_TYPE_LABELS[event.eventType]}` : ""}
          </Muted>
        </View>

        {event.meetLink ? (
          <Button
            title="Entrar com Google Meet"
            icon="videocam"
            onPress={() => void Linking.openURL(event.meetLink!)}
          />
        ) : null}

        <Card>
          {data.recurring ? <Info icon="repeat">{data.recurrenceLabel ?? "Evento recorrente"}</Info> : null}
          {event.location ? <Info icon="location-outline">{event.location}</Info> : null}
          {event.description ? <Info icon="reorder-three-outline">{event.description}</Info> : null}
          {!data.recurring && !event.location && !event.description ? <Muted>Sem local ou descrição.</Muted> : null}
          {event.attachments.map((file) => (
            <Chip
              key={file.url}
              label={file.title}
              icon="attach-outline"
              onPress={() => void Linking.openURL(file.url)}
            />
          ))}
        </Card>

        {guests.length ? (
          <Card>
            <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>
              {guests.length} convidado(s) · {guests.filter((g) => g.response === "accepted").length} aceitaram
            </Text>
            {guests.map((guest) => {
              const [icon, tint] = RESPONSE_ICONS[guest.response]
              return (
                <Row key={guest.email} gap={spacing.sm}>
                  <Ionicons name={icon} size={18} color={colors[tint]} />
                  <Text style={[font.body, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                    {guest.name || guest.email}
                  </Text>
                  <Muted>
                    {guest.organizer ? "Organizador · " : guest.optional ? "Opcional · " : ""}
                    {RESPONSE_LABELS[guest.response]}
                  </Muted>
                </Row>
              )
            })}
          </Card>
        ) : null}

        {can?.clients && event.icalUid ? (
          <Card>
            {data.clientHidden ? (
              <Muted>Ligado a um cliente fora do seu acesso.</Muted>
            ) : can.update ? (
              <PickerField
                label="Cliente"
                options={(clients.data ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
                value={data.client ? [data.client.id] : []}
                onChange={(v) => linkClient(v[0] ?? null)}
                disabled={setClient.isPending}
                allowNone
                noneLabel="Sem cliente"
              />
            ) : (
              <Info icon="business-outline">{data.client?.name ?? "Sem cliente"}</Info>
            )}
          </Card>
        ) : null}

        {params.own && can?.update && event.myResponse ? (
          <Card>
            <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>Você vai?</Text>
            <Row gap={spacing.sm}>
              {ANSWERS.map((a) => (
                <Button
                  key={a.response}
                  title={a.label}
                  compact
                  variant={event.myResponse === a.response ? "primary" : "secondary"}
                  disabled={busy}
                  style={{ flex: 1 }}
                  onPress={() => answer(a.response)}
                />
              ))}
            </Row>
            {data.recurring ? (
              <SwitchRow label="Responder pela série inteira" value={wholeSeries} onChange={setWholeSeries} />
            ) : null}
          </Card>
        ) : null}

        {event.htmlLink ? (
          <Button
            title="Abrir no Google Agenda"
            icon="open-outline"
            variant="ghost"
            onPress={() => void Linking.openURL(event.htmlLink!)}
          />
        ) : null}
        {can?.update && event.canEdit ? (
          <Button
            title="Editar"
            icon="create-outline"
            disabled={busy}
            onPress={() =>
              router.push({
                pathname: "/agenda/form",
                params: { calendarId: params.calendarId, eventId: params.eventId, zone: params.zone },
              })
            }
          />
        ) : null}
        {can?.delete && event.canEdit ? (
          <Button title="Excluir" icon="trash-outline" variant="danger" disabled={busy} onPress={askDelete} />
        ) : null}
      </Screen>
      <ChangeOptions request={ask} busy={remove.isPending} onClose={() => setAsk(null)} />
    </>
  )
}

function Info({ icon, children }: { icon: keyof typeof Ionicons.glyphMap; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
      <Ionicons name={icon} size={18} color={colors.muted} style={{ marginTop: 2 }} />
      <Text style={[font.body, { color: colors.text, flex: 1 }]} selectable>
        {children}
      </Text>
    </Row>
  )
}
