/** AI instructions and legal texts: list, edit, activate and delete. */
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Muted, Row, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { confirmAction, Loaded, sortOptions, toSort, useAct } from "@/modules/integrations/shared"
import { spacing } from "@/theme/theme"

type Item = { id: string; title: string; content: string; status: boolean; key?: string | null; usage?: string; position?: number; slug?: string }
type Data = { data: Item[]; meta: { total: number } }

function TextList({ kind, usages = {} }: { kind: "ai" | "legal"; usages?: Record<string, string> }) {
  const ai = kind === "ai"
  const prefix = ai ? "aiInstructions" : "legal"
  const [filters, setFilters] = useState({ usage: "", origin: "", status: "" })
  const [sort, setSort] = useState(ai ? "position:asc" : "title:asc")
  const [search, setSearch] = useState("")
  const [editing, setEditing] = useState<Item | "new" | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const query = useRpc<Data>(`${prefix}.list`, [
    { pageSize: 50, search, sort: toSort(sort), filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) },
  ])
  const refresh = () => void query.refetch()
  const act = useAct(refresh)
  const toast = useToast()
  const usageOptions = Object.entries(usages).map(([id, name]) => ({ id, name }))

  if (editing) {
    return (
      <TextForm
        ai={ai}
        usageOptions={usageOptions}
        item={editing === "new" ? null : editing}
        onClose={(saved) => {
          setEditing(null)
          if (saved) refresh()
        }}
      />
    )
  }

  return (
    <>
      <Button title={ai ? "Nova instrução" : "Novo texto"} icon="add" onPress={() => setEditing("new")} />
      {ai ? (
        <>
          <PickerField label="Onde vale" clearable placeholder="Todos" options={usageOptions} value={filters.usage ? [filters.usage] : []} onChange={(v) => setFilters((f) => ({ ...f, usage: v[0] ?? "" }))} />
          <PickerField label="Origem" clearable placeholder="Todas" options={[{ id: "system", name: "Do sistema" }, { id: "custom", name: "Personalizada" }]} value={filters.origin ? [filters.origin] : []} onChange={(v) => setFilters((f) => ({ ...f, origin: v[0] ?? "" }))} />
        </>
      ) : null}
      <PickerField label="Status" clearable placeholder="Todos" options={[{ id: "true", name: "Ativo" }, { id: "false", name: "Inativo" }]} value={filters.status ? [filters.status] : []} onChange={(v) => setFilters((f) => ({ ...f, status: v[0] ?? "" }))} />
      <PickerField
        label="Ordenar por"
        options={sortOptions(ai ? [["position", "Ordem"], ["title", "Título"], ["updatedAt", "Atualizado em"]] : [["title", "Título"], ["slug", "Endereço"], ["updatedAt", "Atualizado em"]])}
        value={[sort]}
        onChange={(v) => v[0] && setSort(v[0])}
      />
      <TextField label="Buscar" value={search} onChangeText={setSearch} autoCorrect={false} />
      {ai && filters.usage ? (
        <Button
          title="Ver prompt montado"
          variant="secondary"
          onPress={() =>
            void rpc<{ preview: unknown }>("aiInstructions.preview", filters.usage)
              .then((r) => setPreview(typeof r.preview === "string" ? r.preview : JSON.stringify(r.preview, null, 2)))
              .catch((e) => toast(errorMessage(e), "error"))
          }
        />
      ) : null}
      {preview !== null ? (
        <Card>
          <Muted>{preview}</Muted>
          <Button title="Fechar" compact variant="ghost" onPress={() => setPreview(null)} />
        </Card>
      ) : null}
      <Loaded query={query}>
        {(data) => (
          <>
            {!data.data.length ? <Muted>Nada encontrado.</Muted> : null}
            {data.data.map((item) => (
              <Card key={item.id}>
                <Row gap={spacing.sm} wrap>
                  <Badge label={item.status ? "Ativo" : "Inativo"} color={item.status ? "#22c55e" : "#6b7280"} />
                  {ai ? <Badge label={usages[item.usage ?? ""] ?? item.usage ?? ""} color="#3b82f6" /> : null}
                </Row>
                <SectionTitle>{item.title}</SectionTitle>
                <Muted>{ai ? `Ordem ${item.position}${item.key ? " · do sistema" : ""}` : `/${item.slug}`}</Muted>
                <Muted numberOfLines={3}>{item.content}</Muted>
                <Row gap={spacing.sm} wrap>
                  <Button title="Editar" compact variant="secondary" onPress={() => setEditing(item)} />
                  <Button title={item.status ? "Inativar" : "Ativar"} compact variant="ghost" onPress={() => void act(`${prefix}.setStatus`, [item.id, !item.status], "Atualizado")} />
                  {item.key ? (
                    <Button title="Restaurar padrão" compact variant="ghost" onPress={() => confirmAction("Restaurar o texto padrão?", item.title, "Restaurar", () => void act("aiInstructions.restoreDefault", [item.id], "Texto restaurado"))} />
                  ) : null}
                  <Button title="Excluir" compact variant="ghost" onPress={() => confirmAction("Excluir?", `"${item.title}" será excluído.`, "Excluir", () => void act(`${prefix}.delete`, [item.id], "Excluído"))} />
                </Row>
              </Card>
            ))}
          </>
        )}
      </Loaded>
    </>
  )
}

function TextForm({
  ai,
  item,
  usageOptions,
  onClose,
}: {
  ai: boolean
  item: Item | null
  usageOptions: { id: string; name: string }[]
  onClose: (saved: boolean) => void
}) {
  const [form, setForm] = useState({
    title: item?.title ?? "",
    content: item?.content ?? "",
    status: item?.status ?? true,
    usage: item?.usage ?? "GENERAL",
    position: String(item?.position ?? 0),
    slug: item?.slug ?? "",
  })
  const act = useAct(() => {})
  const patch = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }))
  const save = async () => {
    const { title, content, status, usage, position, slug } = form
    const input = ai ? { title, content, status, usage, position: Number(position) || 0 } : { title, content, status, slug }
    if (await act(ai ? "aiInstructions.save" : "legal.save", [input, item?.id ?? ""], "Salvo")) onClose(true)
  }
  return (
    <Card>
      <TextField label="Título" value={form.title} onChangeText={(title) => patch({ title })} />
      {ai ? (
        <>
          <PickerField label="Onde vale" options={usageOptions} value={[form.usage]} onChange={(v) => v[0] && patch({ usage: v[0] })} />
          <TextField label="Ordem" value={form.position} onChangeText={(position) => patch({ position })} keyboardType="number-pad" />
        </>
      ) : (
        <TextField label="Endereço (slug)" value={form.slug} onChangeText={(slug) => patch({ slug })} autoCapitalize="none" />
      )}
      <TextField label="Texto" value={form.content} onChangeText={(content) => patch({ content })} multiline />
      <SwitchRow label="Ativo" value={form.status} onChange={(status) => patch({ status })} />
      <Button title="Salvar" onPress={() => void save()} />
      <Button title="Cancelar" variant="ghost" onPress={() => onClose(false)} />
    </Card>
  )
}

export function AiInstructions() {
  const query = useRpc<{ usages: Record<string, string> }>("settings.ai", [])
  return <Loaded query={query}>{(d) => <TextList kind="ai" usages={d.usages} />}</Loaded>
}

export function LegalTexts() {
  return <TextList kind="legal" />
}
