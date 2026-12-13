/** Papéis e permissões (web admin/roles). */
import { router, Stack, useFocusEffect } from "expo-router"
import { useCallback, useState } from "react"

import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { Badge, Button, Card, Muted, Row, Screen, SectionTitle, TextField } from "@/components/ui"
import { confirmAction, Loaded, useAct } from "@/modules/integrations/shared"
import { spacing } from "@/theme/theme"

type Role = { id: string; name: string; description: string | null; isSystem: boolean; _count: { rolePermissions: number; userRoles: number } }

const SORTS = [
  { id: "name", name: "Nome" },
  { id: "permissions", name: "Mais permissões" },
  { id: "users", name: "Mais usuários" },
]

export default function RolesScreen() {
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState("name")
  const query = useRpc<Role[]>("roles.list", [])
  const refetch = query.refetch
  const act = useAct(() => void refetch())
  const { can } = useSession()
  useFocusEffect(useCallback(() => void refetch(), [refetch]))

  return (
    <Loaded query={query}>
      {(roles) => {
        const visible = roles
          .filter((r) => `${r.name} ${r.description ?? ""}`.toLowerCase().includes(search.toLowerCase()))
          .sort((a, b) =>
            sort === "permissions"
              ? b._count.rolePermissions - a._count.rolePermissions
              : sort === "users"
                ? b._count.userRoles - a._count.userRoles
                : a.name.localeCompare(b.name)
          )
        return (
          <Screen keyboard refreshing={query.isRefetching} onRefresh={() => void refetch()}>
            <Stack.Screen options={{ title: "Papéis e permissões" }} />
            {can("roles", "create") ? <Button title="Novo papel" icon="add" onPress={() => router.push("/admin/roles/editor")} /> : null}
            <PickerField label="Ordenar por" options={SORTS} value={[sort]} onChange={(v) => v[0] && setSort(v[0])} />
            <TextField label="Buscar" value={search} onChangeText={setSearch} autoCorrect={false} />
            {!visible.length ? <Muted>Nenhum papel encontrado.</Muted> : null}
            {visible.map((role) => (
              <Card key={role.id}>
                <SectionTitle>{role.name}</SectionTitle>
                {role.isSystem ? <Badge label="sistema" color="#6b7280" /> : null}
                {role.description ? <Muted>{role.description}</Muted> : null}
                <Muted>
                  {role._count.rolePermissions} permissões · {role._count.userRoles} usuários
                </Muted>
                <Row gap={spacing.sm} wrap>
                  <Button title="Abrir" compact variant="secondary" onPress={() => router.push({ pathname: "/admin/roles/editor", params: { id: role.id } })} />
                  {can("roles", "delete") && !role.isSystem ? (
                    <Button title="Excluir" compact variant="ghost" onPress={() => confirmAction("Excluir papel?", `"${role.name}" será excluído.`, "Excluir", () => void act("roles.delete", [role.id], "Papel excluído"))} />
                  ) : null}
                </Row>
              </Card>
            ))}
          </Screen>
        )
      }}
    </Loaded>
  )
}
