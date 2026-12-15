/** Role form with the permission tree (module → resource → action). */
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { errorMessage } from "@/api/client"
import { rpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { useToast } from "@/components/toast"
import { Button, Card, Muted, Screen, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { Loaded } from "@/modules/integrations/shared"

type Permission = {
  id: string
  resource: string
  resourceLabel: string
  action: string
  name: string
  module: string
  /** Sidebar module and page (same tree as the web menu). */
  moduleLabel: string
  subgroup: string | null
  pageLabel: string
}
type Data = {
  role: {
    name: string
    description: string | null
    isSystem: boolean
    rolePermissions: { permissionId: string }[]
  } | null
  permissions: Permission[]
}

export default function RoleEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const query = useQuery({
    queryKey: ["role", id ?? "new"],
    gcTime: 0,
    queryFn: async (): Promise<Data> => {
      const [role, permissions] = await Promise.all([
        id ? rpc<Data["role"]>("roles.get", id) : null,
        rpc<Permission[]>("roles.permissions"),
      ])
      if (id && !role) throw new Error("Papel não encontrado")
      return { role, permissions }
    },
  })
  return <Loaded query={query}>{(data) => <Editor id={id} {...data} />}</Loaded>
}

function Editor({ id, role, permissions }: Data & { id?: string }) {
  const [name, setName] = useState(role?.name ?? "")
  const [description, setDescription] = useState(role?.description ?? "")
  const [selected, setSelected] = useState(() => new Set(role?.rolePermissions.map((p) => p.permissionId)))
  const [open, setOpen] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const { can } = useSession()
  const canSave = can("roles", id ? "update" : "create")

  const set = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      for (const x of ids)
        if (on) next.add(x)
        else next.delete(x)
      return next
    })

  const term = search.trim().toLowerCase()
  const visible = permissions.filter(
    (p) =>
      !term ||
      `${p.moduleLabel} ${p.subgroup ?? ""} ${p.pageLabel} ${p.resourceLabel} ${p.name}`.toLowerCase().includes(term)
  )
  // Rows arrive in sidebar order, so first appearance keeps the menu's order.
  const modules = [...new Set(visible.map((p) => p.moduleLabel))]

  const save = async () => {
    setBusy(true)
    try {
      const body = { name, description, permissionIds: [...selected] }
      if (id) await rpc("roles.update", id, body)
      else await rpc("roles.create", body)
      toast(id ? "Papel atualizado" : "Papel criado")
      router.back()
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: role ? role.name : "Novo papel" }} />
      <Card>
        <TextField
          label="Nome"
          value={name}
          onChangeText={setName}
          editable={canSave && !role?.isSystem}
          autoCapitalize="none"
        />
        <TextField label="Descrição" value={description} onChangeText={setDescription} editable={canSave} />
      </Card>
      <SectionTitle>
        Permissões ({selected.size}/{permissions.length})
      </SectionTitle>
      {canSave ? (
        <>
          <Button
            title="Selecionar todas"
            compact
            variant="secondary"
            onPress={() =>
              set(
                permissions.map((p) => p.id),
                true
              )
            }
          />
          <Button title="Limpar seleção" compact variant="ghost" onPress={() => setSelected(new Set())} />
        </>
      ) : null}
      <TextField label="Buscar permissão" value={search} onChangeText={setSearch} autoCorrect={false} />
      {modules.map((module) => {
        const items = visible.filter((p) => p.moduleLabel === module)
        const count = items.filter((p) => selected.has(p.id)).length
        const expanded = !!term || open === module
        return (
          <Card key={module}>
            <SectionTitle>{module}</SectionTitle>
            <SwitchRow
              label={`Módulo inteiro (${count}/${items.length})`}
              value={count === items.length}
              onChange={(on) =>
                canSave &&
                set(
                  items.map((p) => p.id),
                  on
                )
              }
            />
            <Button
              title={expanded ? "Recolher" : "Ver permissões"}
              compact
              variant="ghost"
              onPress={() => setOpen(open === module ? null : module)}
            />
            {expanded
              ? [...new Set(items.map((p) => p.pageLabel))].map((page) => {
                  const actions = items.filter((p) => p.pageLabel === page)
                  return (
                    <Card key={page}>
                      <Muted>{actions[0].subgroup ? `${actions[0].subgroup} › ${page}` : page}</Muted>
                      {actions.map((p) => (
                        <SwitchRow
                          key={p.id}
                          label={p.name}
                          value={selected.has(p.id)}
                          onChange={(on) => canSave && set([p.id], on)}
                        />
                      ))}
                    </Card>
                  )
                })
              : null}
          </Card>
        )
      })}
      {canSave ? <Button title="Salvar" loading={busy} onPress={() => void save()} /> : null}
    </Screen>
  )
}
