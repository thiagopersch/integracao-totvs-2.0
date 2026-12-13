/**
 * Cadastros › Clientes › Histórico de gerações (components/rubeus-history/client-generation-history):
 * one tab per Rubeus tool the user can run; each generation can be excluded from the history.
 */
import { Stack, useLocalSearchParams, router } from "expo-router"
import { useState } from "react"
import { Alert, ScrollView, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Button, Card, Chip, EmptyState, ErrorState, Muted, Row, Screen, SkeletonList } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { font, spacing, useTheme } from "@/theme/theme"

type Generation = { id: string; tool: string; title: string; createdAt: string; userName: string | null }
type History = { tools: { tool: string; label: string }[]; generations: Generation[] } | null

export default function ClientHistoryScreen() {
  const { colors } = useTheme()
  const toast = useToast()
  const { id } = useLocalSearchParams<{ id: string }>()
  const query = useRpc<History>("clients.generations", [id])
  const remove = useRpcMutation<{ success: boolean; error?: string }>("clients.deleteGeneration")
  const [tab, setTab] = useState<string | null>(null)

  if (query.isPending) {
    return (
      <Screen>
        <SkeletonList count={4} />
      </Screen>
    )
  }
  if (query.isError || !query.data) {
    return (
      <Screen>
        <ErrorState message="Não foi possível carregar o histórico." onRetry={() => void query.refetch()} />
      </Screen>
    )
  }
  const { tools, generations } = query.data
  const current = tab ?? tools.find((t) => generations.some((g) => g.tool === t.tool))?.tool ?? tools[0]?.tool ?? null
  const rows = generations.filter((g) => g.tool === current)

  const confirmDelete = (g: Generation) =>
    Alert.alert(
      "Excluir geração do histórico?",
      `"${g.title}" será removida do histórico do cliente. Essa ação não pode ser desfeita.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () =>
            remove.mutate([g.id], {
              onSuccess: (res) =>
                res.success ? toast("Geração excluída do histórico") : toast(res.error ?? "Falha ao excluir", "error"),
              onError: (error) => toast(errorMessage(error), "error"),
            }),
        },
      ]
    )

  return (
    <>
      <Stack.Screen options={{ title: "Histórico de gerações" }} />
      <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
        <Muted>
          Documentações, buscas, comparações, logs e testes gerados pelas ferramentas Rubeus para este cliente.
        </Muted>
        {!tools.length ? (
          <EmptyState icon="lock-closed-outline" title="Você não tem acesso a nenhuma ferramenta Rubeus." />
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {tools.map((t) => (
                <Chip
                  key={t.tool}
                  label={`${t.label} (${generations.filter((g) => g.tool === t.tool).length})`}
                  selected={t.tool === current}
                  onPress={() => setTab(t.tool)}
                />
              ))}
            </ScrollView>
            {!rows.length ? (
              <EmptyState icon="time-outline" title="Nenhuma geração salva para este cliente." />
            ) : (
              rows.map((g) => (
                <Card key={g.id} style={{ gap: spacing.sm }}>
                  <View style={{ gap: 2 }}>
                    <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>{g.title}</Text>
                    <Muted>
                      {formatDateTime(g.createdAt)}
                      {g.userName ? ` · ${g.userName}` : ""}
                    </Muted>
                  </View>
                  <Row gap={spacing.sm}>
                    <Button
                      title="Abrir"
                      icon="open-outline"
                      variant="secondary"
                      compact
                      onPress={() => router.push({ pathname: "/rubeus/generation", params: { id: g.id } })}
                    />
                    <Button
                      title="Excluir"
                      icon="trash-outline"
                      variant="ghost"
                      compact
                      onPress={() => confirmDelete(g)}
                    />
                  </Row>
                </Card>
              ))
            )}
          </>
        )}
      </Screen>
    </>
  )
}
