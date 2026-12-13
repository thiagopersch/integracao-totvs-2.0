/**
 * One mapped process (web /operations/projects/mapper/[projetoId]): mapping, extra information,
 * viewer and visual prototype, plus finalize, rename, import, exports and "save as model".
 */
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState, type ReactNode } from "react"
import { Alert, ScrollView, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Body, Button, Card, Chip, ErrorState, IconButton, Muted, Row, Screen, SkeletonList, SwitchRow, TextField } from "@/components/ui"
import { pickText, shareBase64, shareText } from "@/lib/files"
import { useProject, type ProjectStore } from "@/modules/mapper/data"
import { FieldsByStage } from "@/modules/mapper/fields-by-stage"
import { InfoTab, ViewerTab } from "@/modules/mapper/info"
import { PrototypeTab } from "@/modules/mapper/prototype"
import { StagesSection } from "@/modules/mapper/stages"
import type { MapeadorGerarPara } from "@/modules/mapper/types"
import { ActionSheet } from "@/modules/projects/action-sheet"
import { spacing } from "@/theme/theme"

const TABS = [
  ["mapping", "Mapeamento"],
  ["info", "Informações adicionais"],
  ["viewer", "Visualizador"],
  ["prototype", "Protótipo visual"],
] as const

type Tab = (typeof TABS)[number][0]
type Dialog = "menu" | "rename" | "finalize" | "model" | null
type File = { base64: string; fileName: string }

export default function MapperProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const store = useProject(id)
  const toast = useToast()
  const [tab, setTab] = useState<Tab>("mapping")
  const [dialog, setDialog] = useState<Dialog>(null)
  const { query, projeto } = store
  const can = query.data?.can

  const attempt = async (run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      toast(errorMessage(error), "error")
    }
  }
  const exportJson = () =>
    attempt(async () => {
      const { json, fileName } = await rpc<{ json: string; fileName: string }>("mapeador.exportJson", id)
      await shareText(json, fileName)
    })
  const exportXlsx = () =>
    attempt(async () => {
      const file = await rpc<File>("mapeador.exportXlsx", id)
      await shareBase64(file.base64, file.fileName)
    })
  const exportPrototype = (kind: "pdf" | "html", gerarPara: MapeadorGerarPara, view: "desktop" | "mobile") =>
    attempt(async () => {
      if (kind === "pdf") {
        const file = await rpc<File>("mapeador.exportPdf", id, gerarPara, view === "mobile" ? "portrait" : "landscape")
        await shareBase64(file.base64, file.fileName)
      } else {
        const { html, fileName } = await rpc<{ html: string; fileName: string }>("mapeador.exportPrototype", id, gerarPara)
        await shareText(html, fileName)
      }
    })
  const importJson = () =>
    attempt(async () => {
      const json = await pickText()
      if (!json) return
      const result = await rpc<{ data: { id: string } }>("mapeador.import", json)
      await store.reload()
      router.push({ pathname: "/projects/mapper/[id]", params: { id: result.data.id } })
    })

  return (
    <>
      <Stack.Screen
        options={{
          title: projeto?.nome ?? "Mapeamento",
          headerRight: () => (projeto ? <IconButton icon="ellipsis-horizontal" label="Ações do projeto" onPress={() => setDialog("menu")} /> : null),
        }}
      />
      <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()} keyboard>
        {query.isPending ? (
          <SkeletonList count={4} height={80} />
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : !projeto || !can ? (
          <ErrorState message="Projeto não encontrado." onRetry={() => router.back()} />
        ) : (
          <View style={{ gap: spacing.md }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {TABS.map(([value, label]) => (
                <Chip key={value} label={label} selected={tab === value} onPress={() => setTab(value)} />
              ))}
            </ScrollView>
            {tab === "mapping" ? (
              <>
                <Section title="Etapas da ficha" hint={`${projeto.etapas.length} etapa(s)`}>
                  <StagesSection store={store} canUpdate={can.update} />
                </Section>
                <Section title="Campos por etapa" hint="Passos, campos, botões, pop-ups e feedbacks de cada etapa">
                  <FieldsByStage store={store} canUpdate={can.update} />
                </Section>
              </>
            ) : tab === "info" ? (
              <InfoTab store={store} canUpdate={can.update} />
            ) : tab === "viewer" ? (
              <ViewerTab store={store} onExportXlsx={exportXlsx} onExportPdf={() => exportPrototype("pdf", "atual", "desktop")} />
            ) : (
              <PrototypeTab store={store} canUpdate={can.update} onExport={exportPrototype} />
            )}
          </View>
        )}
      </Screen>

      <ActionSheet
        visible={dialog === "menu"}
        title={projeto?.nome ?? ""}
        onClose={() => setDialog((d) => (d === "menu" ? null : d))}
        actions={[
          ...(can?.update
            ? [
                { label: "Finalizar layout", icon: "checkmark-circle-outline" as const, onPress: () => setDialog("finalize") },
                { label: "Renomear", icon: "pencil-outline" as const, onPress: () => setDialog("rename") },
              ]
            : []),
          ...(can?.create ? [{ label: "Importar JSON", icon: "cloud-upload-outline" as const, onPress: () => void importJson() }] : []),
          { label: "Exportar JSON", icon: "code-download-outline", onPress: () => void exportJson() },
          { label: "Exportar Excel", icon: "grid-outline", onPress: () => void exportXlsx() },
          { label: "Salvar como modelo", icon: "bookmark-outline", onPress: () => setDialog("model") },
        ]}
      />
      {dialog === "rename" && projeto ? <RenameSheet store={store} name={projeto.nome} onClose={() => setDialog(null)} /> : null}
      {dialog === "finalize" ? <FinalizeSheet store={store} onClose={() => setDialog(null)} onModel={() => setDialog("model")} /> : null}
      {dialog === "model" && projeto ? <ModelSheet id={id} name={projeto.nome} onClose={() => setDialog(null)} /> : null}
    </>
  )
}

/** The web's collapsible sections of the mapping tab, closed until opened. */
function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <View style={{ gap: spacing.sm }}>
      <Card onPress={() => setOpen((v) => !v)}>
        <Row>
          <View style={{ flex: 1 }}>
            <Body style={{ fontWeight: "600" }}>{title}</Body>
            <Muted>{hint}</Muted>
          </View>
          <IconButton icon={open ? "chevron-up" : "chevron-down"} label={open ? `Recolher ${title}` : `Expandir ${title}`} onPress={() => setOpen((v) => !v)} />
        </Row>
      </Card>
      {open ? children : null}
    </View>
  )
}

function RenameSheet({ store, name, onClose }: { store: ProjectStore; name: string; onClose: () => void }) {
  const [value, setValue] = useState(name)
  return (
    <SheetModal
      visible
      title="Renomear projeto"
      onClose={onClose}
      applyLabel="Salvar"
      applyDisabled={value.trim().length < 2}
      onApply={() => {
        store.patch((p) => ({ ...p, nome: value.trim() }))
        void store.write("mapeador.rename", store.id, value.trim())
        onClose()
      }}
    >
      <TextField label="Nome do projeto" value={value} onChangeText={setValue} />
    </SheetModal>
  )
}

function FinalizeSheet({ store, onClose, onModel }: { store: ProjectStore; onClose: () => void; onModel: () => void }) {
  const toast = useToast()
  const [step, setStep] = useState<"question" | "client" | "destination">("question")
  const [client, setClient] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const clients = store.query.data?.clientes ?? []

  const link = async () => {
    setSaving(true)
    const ok = await store.write("mapeador.setClient", store.id, client[0])
    setSaving(false)
    if (!ok) return
    const found = clients.find((c) => c.id === client[0])
    toast(found ? `Projeto vinculado ao cliente "${found.name}"` : "Cliente definido")
    onClose()
  }

  return (
    <SheetModal
      visible
      title={step === "client" ? "Selecione o cliente" : "Finalizar layout"}
      onClose={onClose}
      applyLabel="Confirmar"
      applyLoading={saving}
      applyDisabled={!client[0]}
      onApply={step === "client" ? link : undefined}
    >
      {step === "question" ? (
        <>
          <Body>Este layout é para um cliente específico?</Body>
          <Row>
            <Button title="Sim" onPress={() => setStep("client")} />
            <Button title="Não" variant="secondary" onPress={() => setStep("destination")} />
          </Row>
        </>
      ) : step === "client" ? (
        <PickerField label="Cliente" options={clients.map((c) => ({ id: c.id, name: c.name }))} value={client} onChange={setClient} />
      ) : (
        <>
          <Body>Como você quer guardar este layout?</Body>
          <Button
            title="Salvar como rascunho"
            variant="secondary"
            onPress={() => {
              toast("Projeto mantido como rascunho")
              onClose()
            }}
          />
          <Button title="Salvar como modelo" onPress={onModel} />
        </>
      )}
    </SheetModal>
  )
}

function ModelSheet({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const toast = useToast()
  const [value, setValue] = useState(name)
  const [isDefault, setDefault] = useState(false)
  const [saving, setSaving] = useState(false)

  const save = () => {
    const run = async () => {
      setSaving(true)
      try {
        const { data } = await rpc<{ data: { nome: string } }>("mapeador.saveAsTemplate", id, value.trim(), isDefault)
        toast(
          isDefault
            ? `Modelo "${data.nome}" definido como padrão para novos projetos`
            : `Modelo "${data.nome}" salvo — disponível ao criar um novo projeto`
        )
        onClose()
      } catch (error) {
        Alert.alert("Erro ao salvar modelo", errorMessage(error))
      } finally {
        setSaving(false)
      }
    }
    void run()
  }

  return (
    <SheetModal visible title="Salvar como modelo" onClose={onClose} applyLabel="Salvar modelo" applyLoading={saving} applyDisabled={!value.trim()} onApply={save}>
      <Muted>Salva a estrutura atual de etapas e campos como um modelo reutilizável, disponível ao criar um novo projeto.</Muted>
      <TextField label="Nome do modelo" value={value} onChangeText={setValue} />
      <SwitchRow
        label={`Definir como modelo padrão para "${value}"`}
        description='Passa a ser usado no lugar do template "Padrão Rubeus" de mesmo nome para os próximos projetos criados.'
        value={isDefault}
        onChange={setDefault}
      />
    </SheetModal>
  )
}
