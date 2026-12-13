/**
 * Mapeador de Experiências (web /operations/projects/mapper): the mapped processes with search and
 * filters, new project from the Rubeus templates / saved models or from scratch, import and delete.
 */
import { router, Stack } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { Alert, ScrollView, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { PickerField, normalizeSearch } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import {
  Badge,
  Body,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Fab,
  IconButton,
  Muted,
  Row,
  Screen,
  SectionTitle,
  SegmentedControl,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { pickText } from "@/lib/files"
import { formatDate } from "@/lib/format"
import type { MapeadorProjetoSummary, MapeadorTemplateSummary } from "@/modules/mapper/types"
import { spacing, useTheme } from "@/theme/theme"

type Data = {
  projetos: MapeadorProjetoSummary[]
  templates: MapeadorTemplateSummary[]
  clientes: { id: string; name: string; color?: string | null }[]
  can: { create: boolean; delete: boolean }
}

const SORTS = [
  ["updatedAt", "Atualização"],
  ["nome", "Nome"],
  ["etapasCount", "Etapas"],
] as const
type Sort = { field: (typeof SORTS)[number][0]; direction: "asc" | "desc" }

const open = (id: string) => router.push({ pathname: "/projects/mapper/[id]", params: { id } })

export default function MapperScreen() {
  const { colors } = useTheme()
  const toast = useToast()
  const query = useRpc<Data>("mapeador.list")
  const [search, setSearch] = useState("")
  const [client, setClient] = useState<string[]>([])
  const [admission, setAdmission] = useState<string[]>([])
  const [sort, setSort] = useState<Sort>({ field: "updatedAt", direction: "desc" })
  const [creating, setCreating] = useState(false)
  const remove = useRpcMutation("mapeador.delete", { onSuccess: () => toast("Projeto excluído") })
  const importProject = useRpcMutation<{ data: { id: string } }>("mapeador.import")

  const data = query.data
  const items = useMemo(() => {
    const term = normalizeSearch(search.trim())
    return (data?.projetos ?? [])
      .filter(
        (p) =>
          (!client[0] || p.cliente?.id === client[0]) &&
          (!admission[0] || p.nome === admission[0]) &&
          (!term || normalizeSearch([p.nome, p.cliente?.name ?? "", ...p.etapaNomes].join(" ")).includes(term))
      )
      .sort((a, b) => {
        const order =
          sort.field === "etapasCount" ? a.etapasCount - b.etapasCount : String(a[sort.field]).localeCompare(String(b[sort.field]), "pt-BR")
        return sort.direction === "asc" ? order : -order
      })
  }, [data, search, client, admission, sort])

  const names = useMemo(() => [...new Set((data?.projetos ?? []).map((p) => p.nome))].sort((a, b) => a.localeCompare(b, "pt-BR")), [data])

  const confirmDelete = (project: MapeadorProjetoSummary) =>
    Alert.alert("Excluir projeto mapeado", "Esta ação não pode ser desfeita.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () => remove.mutate([project.id], { onError: (e) => toast(errorMessage(e), "error") }),
      },
    ])

  const runImport = async () => {
    try {
      const json = await pickText()
      if (!json) return
      const result = await importProject.mutateAsync([json])
      toast("Projeto importado")
      open(result.data.id)
    } catch (error) {
      toast(errorMessage(error), "error")
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: "Mapeador de Experiências" }} />
      <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()} bottomInset={80}>
        <Muted>Mapeie as etapas, campos e o fluxo de fichas de inscrição e matrícula.</Muted>
        <PickerField label="Cliente" options={(data?.clientes ?? []).map((c) => ({ id: c.id, name: c.name }))} value={client} onChange={setClient} placeholder="Todos" clearable />
        <PickerField label="Forma de ingresso" options={names.map((n) => ({ id: n, name: n }))} value={admission} onChange={setAdmission} placeholder="Todas" clearable />
        <TextField label="Buscar" value={search} onChangeText={setSearch} placeholder="Buscar por forma de ingresso, cliente ou etapa..." />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {SORTS.map(([field, label]) => (
            <Chip
              key={field}
              label={label}
              icon={sort.field === field ? (sort.direction === "asc" ? "arrow-up" : "arrow-down") : undefined}
              selected={sort.field === field}
              onPress={() =>
                setSort((s) => ({ field, direction: s.field === field && s.direction === "asc" ? "desc" : s.field === field ? "asc" : field === "nome" ? "asc" : "desc" }))
              }
            />
          ))}
        </ScrollView>
        {data?.can.create ? <Button title="Importar JSON" compact variant="ghost" icon="cloud-upload-outline" loading={importProject.isPending} onPress={runImport} /> : null}

        {query.isPending ? (
          <SkeletonList count={4} height={88} />
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : !items.length ? (
          <EmptyState
            icon="git-branch-outline"
            title={data?.projetos.length ? "Nenhum projeto encontrado para os filtros aplicados." : "Nenhum projeto mapeado ainda."}
            message={data?.projetos.length ? undefined : 'Toque em "Novo projeto" para começar.'}
          />
        ) : (
          items.map((project) => (
            <Card key={project.id} onPress={() => open(project.id)}>
              <Row>
                <View style={{ flex: 1, gap: spacing.xs }}>
                  <Body style={{ fontWeight: "600" }}>{project.nome}</Body>
                  <Muted>{`${project.etapasCount} etapa(s) · Atualizado em ${formatDate(project.updatedAt)}`}</Muted>
                  {project.cliente ? (
                    <Row>
                      <Badge label={project.cliente.name} color={project.cliente.color || colors.primary} />
                    </Row>
                  ) : null}
                </View>
                {data?.can.delete ? <IconButton icon="trash-outline" label={`Excluir ${project.nome}`} onPress={() => confirmDelete(project)} /> : null}
              </Row>
            </Card>
          ))
        )}
      </Screen>
      {data?.can.create ? <Fab icon="add" label="Novo projeto" onPress={() => setCreating(true)} /> : null}
      {creating && data ? <NewProject data={data} onClose={() => setCreating(false)} /> : null}
    </View>
  )
}

function NewProject({ data, onClose }: { data: Data; onClose: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState<"templates" | "blank">("templates")
  const [picked, setPicked] = useState<string[]>(() => data.templates.filter((t) => t.origem === "rubeus").map((t) => t.id))
  const [name, setName] = useState("")
  const [client, setClient] = useState<string[]>([])
  const [created, setCreated] = useState<string | null>(null)
  const fromTemplates = useRpcMutation<{ data: { id: string } | { id: string }[] }>("mapeador.createFromTemplates")
  const blank = useRpcMutation<{ data: { id: string } }>("mapeador.create")
  const removeModel = useRpcMutation("mapeador.deleteTemplate", { onSuccess: () => toast("Modelo excluído") })

  // The sheet leaves the screen before the new project is pushed (iOS drops it otherwise).
  useEffect(() => {
    if (!created) return
    const timer = setTimeout(() => {
      onClose()
      open(created)
    }, 100)
    return () => clearTimeout(timer)
  }, [created, onClose])

  const submit = () => {
    const onError = (e: Error) => toast(errorMessage(e), "error")
    if (mode === "blank") {
      blank.mutate([name.trim(), client[0] ?? null], { onSuccess: (r) => setCreated(r.data.id), onError })
      return
    }
    fromTemplates.mutate([picked, client[0] ?? null], {
      onSuccess: (r) => {
        const first = Array.isArray(r.data) ? r.data[0] : r.data
        if (first) setCreated(first.id)
        else onClose()
      },
      onError,
    })
  }

  const confirmRemove = (model: MapeadorTemplateSummary) =>
    Alert.alert("Excluir modelo", `Excluir o modelo "${model.nome}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () => {
          setPicked((p) => p.filter((id) => id !== model.id))
          removeModel.mutate([model.id], { onError: (e) => toast(errorMessage(e), "error") })
        },
      },
    ])

  const group = (origin: MapeadorTemplateSummary["origem"]) =>
    data.templates
      .filter((t) => t.origem === origin)
      .map((t) => (
        <Row key={t.id}>
          <View style={{ flex: 1 }}>
            <SwitchRow
              label={t.nome}
              description={`${t.etapasCount} etapas · ${t.itensCount} itens`}
              value={picked.includes(t.id)}
              onChange={(on) => setPicked((p) => (on ? [...p, t.id] : p.filter((id) => id !== t.id)))}
            />
          </View>
          {origin === "modelo" && data.can.delete ? <IconButton icon="trash-outline" label={`Excluir modelo ${t.nome}`} onPress={() => confirmRemove(t)} /> : null}
        </Row>
      ))

  return (
    <SheetModal
      visible
      title="Novo projeto"
      onClose={onClose}
      applyLabel={mode === "blank" ? "Criar" : "Adicionar selecionados"}
      applyLoading={blank.isPending || fromTemplates.isPending}
      applyDisabled={mode === "blank" ? name.trim().length < 2 : !picked.length}
      onApply={submit}
    >
      <SegmentedControl
        options={[
          { value: "templates", label: "Padrão Rubeus" },
          { value: "blank", label: "Criar do zero" },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === "blank" ? (
        <>
          <SectionTitle>Criar processo em branco</SectionTitle>
          <TextField label="Nome do processo" value={name} onChangeText={setName} placeholder="Ex: Vestibular Presencial" />
        </>
      ) : (
        <>
          <Muted>Usar o padrão Rubeus (recomendado)</Muted>
          {group("rubeus")}
          {data.templates.some((t) => t.origem === "modelo") ? <SectionTitle>Meus modelos</SectionTitle> : null}
          {group("modelo")}
        </>
      )}
      <PickerField
        label="Cliente (opcional)"
        options={data.clientes.map((c) => ({ id: c.id, name: c.name }))}
        value={client}
        onChange={setClient}
        placeholder="Nenhum cliente"
        clearable
      />
    </SheetModal>
  )
}
