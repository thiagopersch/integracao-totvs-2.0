/** "Reuniões · {cliente}" (web app/(dashboard)/registry/clients/[id]/meetings). */
import { useInfiniteQuery } from "@tanstack/react-query"
import { Stack, useLocalSearchParams } from "expo-router"
import { Linking, Text } from "react-native"

import { ApiError } from "@/api/client"
import { rpc, rpcKey, useRpc } from "@/api/rpc"
import { Badge, Button, Card, EmptyState, ErrorState, Muted, Row, Screen, SkeletonList } from "@/components/ui"
import { ConnectState } from "@/modules/agenda/connect-state"
import { font, spacing, useTheme } from "@/theme/theme"

type Meeting = {
  linkId: string
  accessible: boolean
  title: string
  when: string
  recurring: boolean
  upcoming: boolean
  organizer: string
  meetLink?: string
  htmlLink?: string
}

export default function ClientMeetingsScreen() {
  const { colors } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const client = useRpc<{ client: { name: string } } | null>("clients.get", [id])
  const query = useInfiniteQuery({
    queryKey: [...rpcKey("agenda.clientMeetings", [id]), "infinite"],
    initialPageParam: "",
    queryFn: ({ pageParam }) =>
      rpc<{ items: Meeting[]; nextCursor: string | null }>("agenda.clientMeetings", id, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  })
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const code = query.error instanceof ApiError ? query.error.code : ""

  return (
    <>
      <Stack.Screen options={{ title: "Reuniões" }} />
      <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
        <Muted>
          {client.data?.client.name ? `${client.data.client.name} · ` : ""}Reuniões ligadas a este cliente que a sua
          conta Google consegue ver
        </Muted>
        {query.isPending ? (
          <SkeletonList count={4} height={84} />
        ) : code === "NOT_CONNECTED" || code === "REAUTH" ? (
          <ConnectState
            configured
            needsReauth={code === "REAUTH"}
            canConfigure={false}
            onReturn={() => void query.refetch()}
          />
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon="calendar-outline" title="Nenhuma reunião ligada a este cliente" />
        ) : (
          items.map((meeting) => (
            <Card key={meeting.linkId}>
              <Text style={[font.body, { color: meeting.accessible ? colors.text : colors.muted, fontWeight: "600" }]}>
                {meeting.accessible ? meeting.title || "(sem título)" : "Sem acesso no seu Google"}
              </Text>
              <Muted>
                {meeting.when}
                {meeting.organizer ? ` · ${meeting.organizer}` : ""}
              </Muted>
              {meeting.accessible ? (
                <Row gap={spacing.sm} wrap>
                  <Badge
                    label={meeting.upcoming ? "Próxima" : "Realizada"}
                    color={meeting.upcoming ? colors.success : colors.muted}
                  />
                  {meeting.recurring ? <Badge label="Série" color={colors.info} /> : null}
                </Row>
              ) : null}
              <Row gap={spacing.sm} wrap>
                {meeting.meetLink ? (
                  <Button
                    title="Entrar no Meet"
                    icon="videocam-outline"
                    variant="secondary"
                    compact
                    onPress={() => void Linking.openURL(meeting.meetLink!)}
                  />
                ) : null}
                {meeting.htmlLink ? (
                  <Button
                    title="Google Agenda"
                    icon="open-outline"
                    variant="ghost"
                    compact
                    onPress={() => void Linking.openURL(meeting.htmlLink!)}
                  />
                ) : null}
              </Row>
            </Card>
          ))
        )}
        {query.hasNextPage ? (
          <Button
            title="Carregar mais"
            variant="secondary"
            loading={query.isFetchingNextPage}
            onPress={() => void query.fetchNextPage()}
          />
        ) : null}
      </Screen>
    </>
  )
}
