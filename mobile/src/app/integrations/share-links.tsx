/** Links compartilhados (web integrations/share-links). The secret link is shown only once. */
import * as Clipboard from "expo-clipboard"
import { Stack } from "expo-router"
import { useState } from "react"
import { Share } from "react-native"

import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Banner, Button, Card, Muted, Row, Screen, SectionTitle, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { confirmAction, Loaded, sortOptions, toSort, useAct } from "@/modules/integrations/shared"
import { spacing } from "@/theme/theme"

type Status = "ACTIVE" | "PAUSED" | "EXPIRED" | "REVOKED"
type Link = {
  id: string
  clientId: string
  client: { name: string }
  name: string
  features: string[]
  config: { tbcIds: string[]; checklistIds: string[]; docTools: string[] }
  expiresAt: string | null
  status: Status
  hasPin: boolean
  lastAccessAt: string | null
  accessCount: number
  isActive: boolean
}
type Data = {
  links: { data: Link[]; meta: { total: number } }
  clients: { id: string; name: string; color: string }[]
  tbcs: { id: string; name: string; clientId: string; checklists: { id: string; name: string }[] }[]
}

const STATUS: Record<Status, { id: Status; name: string; color: string }> = {
  ACTIVE: { id: "ACTIVE", name: "Ativo", color: "#22c55e" },
  PAUSED: { id: "PAUSED", name: "Pausado", color: "#f59e0b" },
  EXPIRED: { id: "EXPIRED", name: "Expirado", color: "#6b7280" },
  REVOKED: { id: "REVOKED", name: "Revogado", color: "#ef4444" },
}
const FEATURES = [
  { id: "LOGS", name: "Análise de logs" },
  { id: "DEMANDS", name: "Demandas" },
  { id: "CHECKLIST", name: "Checklist" },
  { id: "DOCS", name: "Documentação" },
  { id: "REQUESTS", name: "Solicitações" },
  { id: "CLOSING", name: "Fechamento de horas" },
]
const DOC_TOOLS = [
  { id: "DOCS", name: "Documentação" },
  { id: "SQL_DOCS", name: "Consultas SQL" },
  { id: "LOGIC_DOCS", name: "Trilhas de lógica" },
  { id: "COMPARE", name: "Comparação de processos" },
  { id: "FIELD_SEARCH", name: "Busca de elementos" },
  { id: "FORM_TESTS", name: "Testes automatizados" },
]
const DURATIONS = [
  ["15m", "15 minutos"],
  ["30m", "30 minutos"],
  ["1h", "1 hora"],
  ["6h", "6 horas"],
  ["12h", "12 horas"],
  ["1w", "1 semana"],
  ["1M", "1 mês"],
  ["forever", "Para sempre"],
].map(([id, name]) => ({ id, name }))
const OUTCOME: Record<string, string> = { OK: "Acesso liberado", PIN_INVALID: "Código de acesso incorreto", PIN_LOCKED: "Bloqueado por tentativas" }
const SORTS = sortOptions([
  ["status", "Status"],
  ["name", "Nome"],
  ["client", "Cliente"],
  ["expiresAt", "Validade"],
  ["lastAccessAt", "Último acesso"],
  ["accessCount", "Acessos"],
])

const emptyForm = { id: "", name: "", clientId: "", features: ["LOGS", "DEMANDS", "DOCS"], tbcIds: [] as string[], checklistIds: [] as string[], docTools: [] as string[], duration: "1w", pin: "", removePin: false, hasPin: false }
type Form = typeof emptyForm

export default function ShareLinksScreen() {
  const [clientId, setClientId] = useState("")
  const [status, setStatus] = useState("")
  const [sort, setSort] = useState("status:asc")
  const [search, setSearch] = useState("")
  const [pageSize, setPageSize] = useState(20)
  const query = useRpc<Data>("shareLinks.page", [
    { pageSize, search, sort: toSort(sort), filters: { ...(clientId && { clientId }), ...(status && { status }) } },
  ])
  const act = useAct(() => void query.refetch())
  const toast = useToast()
  const { can, serverUrl } = useSession()
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{ name: string; url: string } | null>(null)
  const [renew, setRenew] = useState<{ id: string; duration: string } | null>(null)
  const [accesses, setAccesses] = useState<{ id: string; rows: { id: string; outcome: string; userAgent: string | null; createdAt: string }[] } | null>(null)

  const linkFor = (token: string) => `${serverUrl.replace(/\/+$/, "")}/s#${token}`

  return (
    <Loaded query={query}>
      {(data) => {
        const save = async (f: Form) => {
          setBusy(true)
          const items = data.tbcs.filter((t) => f.tbcIds.includes(t.id)).flatMap((t) => t.checklists.map((c) => c.id))
          const config = {
            tbcIds: f.features.includes("CHECKLIST") ? f.tbcIds : [],
            checklistIds: f.features.includes("CHECKLIST") ? f.checklistIds.filter((id) => items.includes(id)) : [],
            docTools: f.features.includes("DOCS") ? f.docTools : [],
          }
          if (f.id) {
            const ok = await act("shareLinks.update", [f.id, { name: f.name, features: f.features, config, pin: f.pin, removePin: f.removePin }], "Link atualizado")
            if (ok) setForm(null)
          } else {
            const result = await act<{ token: string }>("shareLinks.create", [
              { name: f.name, clientId: f.clientId, features: f.features, config, duration: f.duration, pin: f.pin },
            ])
            if (result) {
              setForm(null)
              setCreated({ name: f.name, url: linkFor(result.token) })
            }
          }
          setBusy(false)
        }
        const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f))
        const clientTbcs = data.tbcs.filter((t) => t.clientId === form?.clientId)

        return (
          <Screen keyboard refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
            <Stack.Screen options={{ title: "Links compartilhados" }} />
            {created ? (
              <Card>
                <SectionTitle>Link de {created.name}</SectionTitle>
                <Muted>{created.url}</Muted>
                <Banner tone="warning" message="Este link não será mostrado de novo. Quem o tiver acessa os módulos liberados." />
                <Row gap={spacing.sm} wrap>
                  <Button title="Copiar" compact onPress={() => void Clipboard.setStringAsync(created.url).then(() => toast("Copiado"))} />
                  <Button title="Compartilhar" compact variant="secondary" onPress={() => void Share.share({ message: created.url })} />
                  <Button title="Concluir" compact variant="ghost" onPress={() => setCreated(null)} />
                </Row>
              </Card>
            ) : null}

            {form ? (
              <Card>
                <SectionTitle>{form.id ? "Editar link" : "Novo link"}</SectionTitle>
                <TextField label="Nome" value={form.name} onChangeText={(name) => patch({ name })} maxLength={120} />
                <PickerField
                  label="Cliente"
                  disabled={!!form.id}
                  options={data.clients}
                  value={form.clientId ? [form.clientId] : []}
                  onChange={(v) => patch({ clientId: v[0] ?? "", tbcIds: [], checklistIds: [] })}
                />
                <PickerField label="O que o cliente pode ver" multiple options={FEATURES} value={form.features} onChange={(features) => patch({ features })} />
                {form.features.includes("CHECKLIST") ? (
                  <>
                    <PickerField label="TBCs do checklist" multiple options={clientTbcs} value={form.tbcIds} onChange={(tbcIds) => patch({ tbcIds })} />
                    <PickerField
                      label="Checklists (vazio = todos)"
                      multiple
                      options={clientTbcs.filter((t) => form.tbcIds.includes(t.id)).flatMap((t) => t.checklists.map((c) => ({ id: c.id, name: `${c.name} · ${t.name}` })))}
                      value={form.checklistIds}
                      onChange={(checklistIds) => patch({ checklistIds })}
                    />
                  </>
                ) : null}
                {form.features.includes("DOCS") ? (
                  <PickerField label="Tipos de documentação (vazio = todos)" multiple options={DOC_TOOLS} value={form.docTools} onChange={(docTools) => patch({ docTools })} />
                ) : null}
                {!form.id ? (
                  <PickerField label="Validade" options={DURATIONS} value={[form.duration]} onChange={(v) => v[0] && patch({ duration: v[0] })} />
                ) : null}
                <TextField
                  label={form.hasPin ? "Novo código de acesso" : "Código de acesso (opcional)"}
                  value={form.pin}
                  onChangeText={(pin) => patch({ pin, removePin: false })}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {form.hasPin ? (
                  <PickerField
                    label="Código atual"
                    options={[{ id: "keep", name: "Manter" }, { id: "remove", name: "Remover" }]}
                    value={[form.removePin ? "remove" : "keep"]}
                    onChange={(v) => patch({ removePin: v[0] === "remove" })}
                  />
                ) : null}
                <Button title="Salvar" loading={busy} onPress={() => void save(form).finally(() => setBusy(false))} />
                <Button title="Cancelar" variant="ghost" onPress={() => setForm(null)} />
              </Card>
            ) : can("share_links", "create") ? (
              <Button title="Novo link" icon="add" onPress={() => setForm(emptyForm)} />
            ) : null}

            <PickerField label="Cliente" clearable placeholder="Todos" options={data.clients} value={clientId ? [clientId] : []} onChange={(v) => setClientId(v[0] ?? "")} />
            <PickerField label="Status" clearable placeholder="Todos" options={Object.values(STATUS)} value={status ? [status] : []} onChange={(v) => setStatus(v[0] ?? "")} />
            <PickerField label="Ordenar por" options={SORTS} value={[sort]} onChange={(v) => v[0] && setSort(v[0])} />
            <TextField label="Buscar" value={search} onChangeText={setSearch} autoCorrect={false} />

            {!data.links.data.length ? <Muted>Nenhum link encontrado.</Muted> : null}
            {data.links.data.map((link) => (
              <Card key={link.id}>
                <Row gap={spacing.sm} wrap>
                  <Badge label={STATUS[link.status].name} color={STATUS[link.status].color} />
                  {link.hasPin ? <Badge label="Com código" color="#64748b" /> : null}
                </Row>
                <SectionTitle>{link.name}</SectionTitle>
                <Muted>{link.client.name}</Muted>
                <Muted>{link.features.map((f) => FEATURES.find((x) => x.id === f)?.name ?? f).join(", ")}</Muted>
                <Muted>Validade: {link.expiresAt ? formatDateTime(link.expiresAt) : "Para sempre"}</Muted>
                <Muted>
                  Acessos: {link.accessCount}
                  {link.lastAccessAt ? ` · último em ${formatDateTime(link.lastAccessAt)}` : ""}
                </Muted>
                <Row gap={spacing.sm} wrap>
                  {link.status !== "REVOKED" && can("share_links", "update") ? (
                    <>
                      <Button title="Editar" compact variant="secondary" onPress={() => setForm({ ...emptyForm, id: link.id, name: link.name, clientId: link.clientId, features: link.features, tbcIds: link.config.tbcIds, checklistIds: link.config.checklistIds, docTools: link.config.docTools, hasPin: link.hasPin })} />
                      <Button title={link.isActive ? "Pausar" : "Ativar"} compact variant="ghost" onPress={() => void act("shareLinks.setActive", [link.id, !link.isActive], "Atualizado")} />
                      <Button title="Validade" compact variant="ghost" onPress={() => setRenew({ id: link.id, duration: "1w" })} />
                    </>
                  ) : null}
                  <Button title="Acessos" compact variant="ghost" onPress={() => void act<{ data: NonNullable<typeof accesses>["rows"] }>("shareLinks.accesses", [link.id]).then((r) => r && setAccesses({ id: link.id, rows: r.data }))} />
                  {link.status !== "REVOKED" && can("share_links", "revoke") ? (
                    <>
                      <Button
                        title="Novo link"
                        compact
                        variant="ghost"
                        onPress={() =>
                          confirmAction("Gerar novo link?", "O endereço atual para de funcionar.", "Gerar", () =>
                            void act<{ token: string }>("shareLinks.rotate", [link.id]).then((r) => r && setCreated({ name: link.name, url: linkFor(r.token) }))
                          )
                        }
                      />
                      <Button title="Revogar" compact variant="ghost" onPress={() => confirmAction("Revogar link?", "O acesso é encerrado e não volta.", "Revogar", () => void act("shareLinks.revoke", [link.id], "Link revogado"))} />
                    </>
                  ) : null}
                  {can("share_links", "delete") ? (
                    <Button title="Excluir" compact variant="ghost" onPress={() => confirmAction("Excluir link?", `"${link.name}" será excluído.`, "Excluir", () => void act("shareLinks.delete", [link.id], "Link excluído"))} />
                  ) : null}
                </Row>
                {renew?.id === link.id ? (
                  <>
                    <PickerField label="Nova validade (a partir de agora)" options={DURATIONS} value={[renew.duration]} onChange={(v) => v[0] && setRenew({ id: link.id, duration: v[0] })} />
                    <Button title="Salvar validade" compact onPress={() => void act("shareLinks.renew", [link.id, { duration: renew.duration }], "Validade atualizada").then(() => setRenew(null))} />
                  </>
                ) : null}
                {accesses?.id === link.id ? (
                  <>
                    {!accesses.rows.length ? <Muted>Nenhum acesso registrado ainda.</Muted> : null}
                    {accesses.rows.map((a) => (
                      <Muted key={a.id}>
                        {formatDateTime(a.createdAt)} · {OUTCOME[a.outcome] ?? a.outcome} · {a.userAgent ?? "Dispositivo desconhecido"}
                      </Muted>
                    ))}
                    <Button title="Fechar acessos" compact variant="ghost" onPress={() => setAccesses(null)} />
                  </>
                ) : null}
              </Card>
            ))}
            {data.links.data.length < data.links.meta.total && pageSize < 50 ? (
              <Button title="Mostrar mais" variant="ghost" onPress={() => setPageSize(50)} />
            ) : null}
          </Screen>
        )
      }}
    </Loaded>
  )
}
