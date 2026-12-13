/** Templates de mensagem (web integrations/message-templates). */
import { router, Stack, useFocusEffect } from "expo-router"
import { useCallback, useState } from "react"

import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { Badge, Button, Card, Muted, Row, Screen, SectionTitle, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { confirmAction, Loaded, sortOptions, toSort, useAct } from "@/modules/integrations/shared"
import { CHANNELS, EVENTS } from "@/modules/integrations/templates"
import { spacing } from "@/theme/theme"

type Template = { id: string; name: string; channel: string; event: string; scope: string; subject: string; isActive: boolean; updatedAt: string }
type Data = { data: Template[]; meta: { total: number } }

const SORTS = sortOptions([
  ["name", "Nome"],
  ["channel", "Canal"],
  ["event", "Evento"],
  ["updatedAt", "Atualizado em"],
])

export default function MessageTemplatesScreen() {
  const [filters, setFilters] = useState({ channel: "", event: "", status: "" })
  const [sort, setSort] = useState("name:asc")
  const [search, setSearch] = useState("")
  const [pageSize, setPageSize] = useState(20)
  const query = useRpc<Data>("messageTemplates.list", [
    { pageSize, search, sort: toSort(sort), filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) },
  ])
  const refetch = query.refetch
  const act = useAct(() => void refetch())
  const { can } = useSession()
  useFocusEffect(useCallback(() => void refetch(), [refetch]))

  return (
    <Loaded query={query}>
      {(data) => (
        <Screen keyboard refreshing={query.isRefetching} onRefresh={() => void refetch()}>
          <Stack.Screen options={{ title: "Templates de mensagem" }} />
          {can("message_templates", "create") ? (
            <Button title="Novo template" icon="add" onPress={() => router.push("/integrations/message-templates/editor")} />
          ) : null}
          <PickerField label="Canal" clearable placeholder="Todos" options={CHANNELS} value={filters.channel ? [filters.channel] : []} onChange={(v) => setFilters((f) => ({ ...f, channel: v[0] ?? "" }))} />
          <PickerField label="Evento" clearable placeholder="Todos" options={EVENTS} value={filters.event ? [filters.event] : []} onChange={(v) => setFilters((f) => ({ ...f, event: v[0] ?? "" }))} />
          <PickerField label="Status" clearable placeholder="Todos" options={[{ id: "active", name: "Ativo" }, { id: "inactive", name: "Inativo" }]} value={filters.status ? [filters.status] : []} onChange={(v) => setFilters((f) => ({ ...f, status: v[0] ?? "" }))} />
          <PickerField label="Ordenar por" options={SORTS} value={[sort]} onChange={(v) => v[0] && setSort(v[0])} />
          <TextField label="Buscar" value={search} onChangeText={setSearch} autoCorrect={false} />
          {!data.data.length ? <Muted>Nenhum template encontrado.</Muted> : null}
          {data.data.map((t) => (
            <Card key={t.id}>
              <Row gap={spacing.sm} wrap>
                <Badge label={t.isActive ? "Ativo" : "Inativo"} color={t.isActive ? "#22c55e" : "#6b7280"} />
                <Badge label={CHANNELS.find((c) => c.id === t.channel)?.name ?? t.channel} color={t.channel === "EMAIL" ? "#3b82f6" : "#22c55e"} />
              </Row>
              <SectionTitle>{t.name}</SectionTitle>
              <Muted>
                {EVENTS.find((e) => e.id === t.event)?.name ?? t.event}
                {t.scope === "ALL_CLIENTS" ? " · Todos os clientes" : ""}
              </Muted>
              {t.channel === "EMAIL" && t.subject ? <Muted>{t.subject}</Muted> : null}
              <Muted>Atualizado em {formatDateTime(t.updatedAt)}</Muted>
              <Row gap={spacing.sm} wrap>
                <Button title="Abrir" compact variant="secondary" onPress={() => router.push({ pathname: "/integrations/message-templates/editor", params: { id: t.id } })} />
                <Button title="Enviar teste" compact variant="ghost" onPress={() => void act<{ message: string }>("messageTemplates.sendTest", [t.id], "Teste enviado")} />
                {can("message_templates", "update") ? (
                  <Button title={t.isActive ? "Inativar" : "Ativar"} compact variant="ghost" onPress={() => void act("messageTemplates.setActive", [t.id, !t.isActive], "Atualizado")} />
                ) : null}
                {can("message_templates", "create") ? (
                  <Button title="Duplicar" compact variant="ghost" onPress={() => void act("messageTemplates.duplicate", [t.id], "Template duplicado (inativo)")} />
                ) : null}
                {can("message_templates", "delete") ? (
                  <Button title="Excluir" compact variant="ghost" onPress={() => confirmAction("Excluir template?", `"${t.name}" será excluído.`, "Excluir", () => void act("messageTemplates.delete", [t.id], "Template excluído"))} />
                ) : null}
              </Row>
            </Card>
          ))}
          {data.data.length < data.meta.total && pageSize < 50 ? <Button title="Mostrar mais" variant="ghost" onPress={() => setPageSize(50)} /> : null}
        </Screen>
      )}
    </Loaded>
  )
}
