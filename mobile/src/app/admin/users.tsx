/** Usuários (web admin/users). */
import * as Clipboard from "expo-clipboard"
import { Stack } from "expo-router"
import { useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Button, Card, Muted, Row, Screen, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { confirmAction, Loaded, sortOptions, toSort, useAct } from "@/modules/integrations/shared"
import { spacing } from "@/theme/theme"

type User = { id: string; name: string; email: string; role: string; status: boolean; changePassword?: boolean; allowedClients: { id: string; name: string }[] }
type Data = { data: User[]; meta: { total: number }; clients: { id: string; name: string }[] }

const ROLES = [
  { id: "ADMIN", name: "Administrador" },
  { id: "MANAGER", name: "Gerente" },
  { id: "USER", name: "Usuário" },
]
const SORTS = sortOptions([
  ["name", "Nome"],
  ["email", "E-mail"],
  ["role", "Perfil"],
  ["status", "Status"],
])

export default function UsersScreen() {
  const [filters, setFilters] = useState({ role: "", status: "" })
  const [sort, setSort] = useState("name:asc")
  const [search, setSearch] = useState("")
  const [pageSize, setPageSize] = useState(20)
  const [editing, setEditing] = useState<User | "new" | null>(null)
  const query = useRpc<Data>("users.page", [
    { pageSize, search, sort: toSort(sort), filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) },
  ])
  const act = useAct(() => void query.refetch())
  const { can } = useSession()

  const resetPassword = (user: User) =>
    confirmAction(
      "Redefinir senha?",
      `Uma senha temporária será gerada para ${user.name}, que precisará defini-la novamente no próximo login.`,
      "Redefinir",
      async () => {
        const res = await act<{ temporaryPassword: string }>("users.resetPassword", [user.id])
        // Shown once, never stored.
        if (res) {
          Alert.alert("Senha temporária gerada", res.temporaryPassword, [
            { text: "Copiar", onPress: () => void Clipboard.setStringAsync(res.temporaryPassword) },
            { text: "Fechar" },
          ])
        }
      }
    )

  return (
    <Loaded query={query}>
      {(data) =>
        editing ? (
          <UserForm
            user={editing === "new" ? null : editing}
            clients={data.clients}
            onClose={(saved) => {
              setEditing(null)
              if (saved) void query.refetch()
            }}
          />
        ) : (
          <Screen keyboard refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
            <Stack.Screen options={{ title: "Usuários" }} />
            {can("users", "create") ? <Button title="Novo usuário" icon="add" onPress={() => setEditing("new")} /> : null}
            <PickerField label="Perfil" clearable placeholder="Todos" options={ROLES} value={filters.role ? [filters.role] : []} onChange={(v) => setFilters((f) => ({ ...f, role: v[0] ?? "" }))} />
            <PickerField label="Status" clearable placeholder="Todos" options={[{ id: "true", name: "Ativo" }, { id: "false", name: "Inativo" }]} value={filters.status ? [filters.status] : []} onChange={(v) => setFilters((f) => ({ ...f, status: v[0] ?? "" }))} />
            <PickerField label="Ordenar por" options={SORTS} value={[sort]} onChange={(v) => v[0] && setSort(v[0])} />
            <TextField label="Buscar" value={search} onChangeText={setSearch} autoCorrect={false} autoCapitalize="none" />
            {!data.data.length ? <Muted>Nenhum usuário encontrado.</Muted> : null}
            {data.data.map((u) => (
              <Card key={u.id}>
                <Row gap={spacing.sm} wrap>
                  <Badge label={u.status ? "Ativo" : "Inativo"} color={u.status ? "#22c55e" : "#6b7280"} />
                  <Badge label={ROLES.find((r) => r.id === u.role)?.name ?? u.role} color="#3b82f6" />
                </Row>
                <SectionTitle>{u.name}</SectionTitle>
                <Muted>{u.email}</Muted>
                <Muted>{u.allowedClients.length ? `Clientes: ${u.allowedClients.map((c) => c.name).join(", ")}` : "Nenhum cliente liberado"}</Muted>
                <Row gap={spacing.sm} wrap>
                  {can("users", "update") ? (
                    <>
                      <Button title="Editar" compact variant="secondary" onPress={() => setEditing(u)} />
                      <Button title={u.status ? "Inativar" : "Ativar"} compact variant="ghost" onPress={() => void act("users.setStatus", [u.id, !u.status], "Atualizado")} />
                      <Button title="Redefinir senha" compact variant="ghost" onPress={() => resetPassword(u)} />
                    </>
                  ) : null}
                  {can("users", "delete") ? (
                    <Button title="Excluir" compact variant="ghost" onPress={() => confirmAction("Excluir usuário?", `"${u.name}" será excluído.`, "Excluir", () => void act("users.delete", [u.id], "Usuário excluído"))} />
                  ) : null}
                </Row>
              </Card>
            ))}
            {data.data.length < data.meta.total && pageSize < 50 ? <Button title="Mostrar mais" variant="ghost" onPress={() => setPageSize(50)} /> : null}
          </Screen>
        )
      }
    </Loaded>
  )
}

function UserForm({ user, clients, onClose }: { user: User | null; clients: Data["clients"]; onClose: (saved: boolean) => void }) {
  const [form, setForm] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    password: "",
    role: user?.role ?? "USER",
    status: user?.status ?? true,
    changePassword: user?.changePassword ?? false,
    clientIds: user?.allowedClients.map((c) => c.id) ?? [],
  })
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const { can } = useSession()
  const patch = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }))

  const save = async () => {
    setBusy(true)
    try {
      const { password, clientIds, ...fields } = form
      const body = {
        ...fields,
        ...(user ? {} : { password }),
        ...(can("users", "update") ? { clientIdsProvided: "true", clientIds } : {}),
      }
      if (user) await rpc("users.update", user.id, body)
      else await rpc("users.create", body)
      toast("Usuário salvo")
      onClose(true)
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: user ? "Editar usuário" : "Novo usuário" }} />
      <Card>
        <TextField label="Nome" value={form.name} onChangeText={(name) => patch({ name })} />
        <TextField label="E-mail" value={form.email} onChangeText={(email) => patch({ email })} autoCapitalize="none" keyboardType="email-address" />
        {!user ? <TextField label="Senha" value={form.password} onChangeText={(password) => patch({ password })} secureTextEntry autoCapitalize="none" /> : null}
        <PickerField label="Perfil" options={ROLES} value={[form.role]} onChange={(v) => v[0] && patch({ role: v[0] })} />
        {can("users", "update") ? (
          <PickerField label="Clientes liberados" multiple clearable options={clients} value={form.clientIds} onChange={(clientIds) => patch({ clientIds })} />
        ) : null}
        <SwitchRow label="Ativo" value={form.status} onChange={(status) => patch({ status })} />
        <SwitchRow label="Trocar senha no próximo login" value={form.changePassword} onChange={(changePassword) => patch({ changePassword })} />
      </Card>
      <Button title="Salvar" loading={busy} onPress={() => void save()} />
      <Button title="Cancelar" variant="ghost" onPress={() => onClose(false)} />
    </Screen>
  )
}
