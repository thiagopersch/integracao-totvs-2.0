/** Favoritos and Templates SOAP (web totvs/soap/{favorites,templates}), grouped by client. */
import { router, Stack } from "expo-router"
import { useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, EmptyState, ErrorState, IconButton, Muted, Row, Screen, SectionTitle, SkeletonList, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { spacing } from "@/theme/theme"

type Item = {
  id: string
  name: string
  description?: string | null
  dataserver: string | null
  process: string | null
  method: string | null
  createdAt: string
  clientId: string | null
}
type Data = { items: Item[]; clients: { id: string; name: string }[] }

export function SavedCalls({ kind }: { kind: "favorite" | "template" }) {
  const favorite = kind === "favorite"
  const toast = useToast()
  const data = useRpc<Data>(favorite ? "soap.favorites" : "soap.templates", [])
  const remove = useRpcMutation(favorite ? "soap.deleteFavorite" : "soap.deleteTemplate")
  const [search, setSearch] = useState("")
  const [newest, setNewest] = useState(true)

  const term = search.trim().toLowerCase()
  const items = [...(data.data?.items ?? [])]
    .filter((i) => !term || `${i.name} ${i.dataserver ?? ""} ${i.method ?? ""}`.toLowerCase().includes(term))
    .sort((a, b) => (newest ? b.createdAt.localeCompare(a.createdAt) : a.name.localeCompare(b.name, "pt-BR")))
  const names = new Map((data.data?.clients ?? []).map((c) => [c.id, c.name]))
  const groups = [...new Set(items.map((i) => (i.clientId && names.has(i.clientId) ? i.clientId : "")))].sort(
    (a, b) => (a ? 0 : 1) - (b ? 0 : 1) || (names.get(a) ?? "").localeCompare(names.get(b) ?? "", "pt-BR")
  )

  const confirm = (item: Item) =>
    Alert.alert(favorite ? "Excluir favorito" : "Excluir template", `Excluir "${item.name}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          remove.mutate([item.id], {
            onSuccess: () => {
              toast(favorite ? "Removido dos favoritos" : "Template removido")
              void data.refetch()
            },
            onError: (e) => Alert.alert("Excluir", errorMessage(e)),
          }),
      },
    ])

  return (
    <Screen refreshing={data.isRefetching} onRefresh={() => void data.refetch()}>
      <Stack.Screen options={{ title: favorite ? "Favoritos SOAP" : "Templates SOAP" }} />
      {data.isError ? <ErrorState message={errorMessage(data.error)} onRetry={() => void data.refetch()} /> : null}
      {data.isPending ? <SkeletonList height={96} /> : null}
      {data.data?.items.length ? (
        <>
          <TextField label="Buscar" value={search} onChangeText={setSearch} autoCorrect={false} />
          <Button title={newest ? "Ordem: mais recentes" : "Ordem: nome (A–Z)"} icon="swap-vertical" variant="secondary" compact onPress={() => setNewest(!newest)} />
        </>
      ) : null}
      {data.data && !data.data.items.length ? (
        <EmptyState
          icon={favorite ? "star-outline" : "bookmark-outline"}
          title={favorite ? "Nenhum favorito" : "Nenhum template"}
          message={favorite ? "Marque chamadas como favoritas para acesso rápido" : "Salve requisições como templates para reutilizar depois"}
        />
      ) : null}
      {groups.map((group) => (
        <SavedGroup key={group} title={names.get(group) ?? "Sem cliente"}>
          {items
            .filter((i) => (i.clientId && names.has(i.clientId) ? i.clientId : "") === group)
            .map((item) => (
              <Card key={item.id} style={{ gap: spacing.sm }}>
                <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
                  <SectionTitle>{item.name}</SectionTitle>
                  <IconButton icon="trash-outline" label={favorite ? "Excluir favorito" : "Excluir template"} onPress={() => confirm(item)} />
                </Row>
                {item.description ? <Muted>{item.description}</Muted> : null}
                <Row wrap gap={spacing.sm}>
                  {item.dataserver ? <Badge label={item.dataserver} color="#64748b" /> : null}
                  {item.method ? <Badge label={item.method} color="#3b82f6" /> : null}
                </Row>
                <Muted>{formatDateTime(item.createdAt)}</Muted>
                <Button
                  title="Abrir no construtor"
                  icon="play"
                  variant="secondary"
                  compact
                  onPress={() => router.push({ pathname: "/totvs/soap/builder", params: { [kind]: item.id } })}
                />
              </Card>
            ))}
        </SavedGroup>
      ))}
    </Screen>
  )
}

function SavedGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Button title={title} icon={open ? "chevron-down" : "chevron-forward"} variant="ghost" compact onPress={() => setOpen(!open)} />
      {open ? children : null}
    </>
  )
}
