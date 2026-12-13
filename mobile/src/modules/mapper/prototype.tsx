/** "Protótipo visual": settings, theme, texts, preview and exports of a project's prototype. */
import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Modal, Platform, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { errorMessage, getApiBaseUrl } from "@/api/client"
import { useRpc } from "@/api/rpc"
import { ColorField } from "@/components/color-field"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { Body, Button, Card, IconButton, Muted, Row, SectionTitle, SegmentedControl, Skeleton, TextField } from "@/components/ui"
import { WebPreview } from "@/components/web-preview"
import { move, uuid } from "@/lib/ids"
import { spacing, useTheme, withAlpha } from "@/theme/theme"

import type { ProjectStore } from "./data"
import { ThemeSheet } from "./theme-sheet"
import {
  DEFAULT_DETALHES_CAMPOS,
  MAPEADOR_DETALHE_CAMPO_TIPO_LABELS,
  type MapeadorDetalheCampo,
  type MapeadorDetalheCampoTipo,
  type MapeadorGerarPara,
  type MapeadorPrototipoConfig,
  type MapeadorTemaDTO,
} from "./types"
import { UploadField } from "./upload-field"

/** The prototype's fixed texts and their defaults (the web edits them by clicking the preview). */
const TEXTS = [
  ["brand.fallback", "EXEMPLO", "Nome da marca (sem logo)"],
  ["btn.login", "LOGIN", "Botão de login"],
  ["landing.titulo", "Escolha o processo seletivo", "Título da página inicial"],
  ["landing.selectLabel", "Selecione uma opção *", "Rótulo da seleção"],
  ["btn.avancar", "AVANÇAR", "Botão avançar"],
  ["portal.perfilNome", "Pedro", "Nome do candidato"],
  ["portal.editarDetalhes", "Editar", "Editar detalhes"],
  ["portal.titulo", "Acompanhe aqui o status da sua inscrição", "Título do portal"],
  ["portal.statusConcluido", "Concluído", "Status concluído"],
  ["portal.statusAguardando", "Aguardando conclusão", "Status aguardando"],
  ["portal.statusPendente", "Pendente", "Status pendente"],
  ["portal.btnAcessarPadrao", "Acessar", "Botão padrão do portal"],
] as const

export function PrototypeTab({
  store,
  canUpdate,
  onExport,
}: {
  store: ProjectStore
  canUpdate: boolean
  onExport: (kind: "pdf" | "html", gerarPara: MapeadorGerarPara, visualizacao: "desktop" | "mobile") => Promise<void>
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const client = useQueryClient()
  const { id, projeto, patch, write, query } = store
  const can = query.data!.can
  const config = projeto!.prototipoConfig
  const gerarPara: MapeadorGerarPara = config.gerarPara ?? "atual"
  const exportView = config.exportVisualizacao ?? "desktop"

  const [themeEditor, setThemeEditor] = useState<MapeadorTemaDTO | "new" | null>(null)
  const [sheet, setSheet] = useState<"texts" | "details" | null>(null)
  const [fullScreen, setFullScreen] = useState(false)
  const [exporting, setExporting] = useState<"pdf" | "html" | null>(null)

  const themes = useRpc<MapeadorTemaDTO[]>("mapeador.themes", [], { enabled: can.readThemes, retry: false })
  const list = themes.data ?? []
  const defaultTheme = list.find((t) => t.nome === "Padrão") ?? null
  const selectable = list.filter((t) => t.id !== defaultTheme?.id)
  const activeTheme = config.temaId ? (list.find((t) => t.id === config.temaId) ?? null) : defaultTheme

  const identity = useRpc<{ clienteNome: string; mudou: boolean } | null>(
    "mapeador.checkIdentity",
    [{ origem: config.origem, clienteId: config.clienteId, corMarca: config.corMarca, logoUrl: config.logoUrl, bgImageUrl: config.bgImageUrl }],
    { enabled: can.readThemes && config.origem === "cliente" && !!config.clienteId, retry: false }
  )
  const preview = useRpc<{ html: string }>("mapeador.exportPrototype", [id, gerarPara], { staleTime: 0 })

  const save = async (change: Partial<MapeadorPrototipoConfig>) => {
    const next = { ...config, ...change }
    patch((p) => ({ ...p, prototipoConfig: next }))
    await write("mapeador.updatePrototype", id, next)
    await client.invalidateQueries({ queryKey: ["rpc", "mapeador", "mapeador.exportPrototype"] })
  }
  const themeConfig = (theme: MapeadorTemaDTO): Partial<MapeadorPrototipoConfig> => ({
    temaId: theme.id,
    corMarca: theme.config.corMarca,
    corBarra: theme.config.corBarra,
    logoUrl: theme.config.logoUrl,
    bgImageUrl: theme.config.bgImageUrl,
    origem: theme.config.origem,
    clienteId: theme.config.clienteId,
  })
  const run = async (kind: "pdf" | "html") => {
    setExporting(kind)
    await onExport(kind, gerarPara, exportView)
    setExporting(null)
  }

  const view = config.visualizacao ?? "desktop"
  // Mobile stacks the columns (the web's data-visualizacao); desktop is laid out wide and scaled down.
  const html = preview.data?.html
    .replace('<div class="mapeador-proto">', `<div class="mapeador-proto" data-visualizacao="${view}">`)
    .replace("width=device-width,initial-scale=1", view === "desktop" ? "width=1024" : "width=device-width,initial-scale=1")
  const renderPreview = (height?: number) =>
    preview.isError ? (
      <Muted>{errorMessage(preview.error)}</Muted>
    ) : html ? (
      <WebPreview html={html} baseUrl={getApiBaseUrl() ?? undefined} height={height} />
    ) : (
      <Skeleton height={height ?? 480} />
    )

  return (
    <View style={{ gap: spacing.md }}>
      {config.origem === "cliente" && identity.data?.mudou ? (
        <Card style={{ backgroundColor: withAlpha(colors.warning, 0.14) }}>
          <Body style={{ fontWeight: "600" }}>Identidade visual do cliente foi alterada</Body>
          <Muted>
            {`A identidade visual adicionada no protótipo, buscada do cliente "${identity.data.clienteNome}", foi alterada no cadastro do cliente. Caso queira utilizar a nova identidade visual, será necessário adicionar um novo tema ao protótipo.`}
          </Muted>
        </Card>
      ) : null}

      <Row>
        <View style={{ flex: 1 }}>
          <SectionTitle>Prévia</SectionTitle>
        </View>
        <IconButton icon="expand-outline" label="Abrir em tela cheia" onPress={() => setFullScreen(true)} />
      </Row>
      {canUpdate ? (
        <SegmentedControl
          options={[
            { value: "desktop", label: "Desktop" },
            { value: "mobile", label: "Mobile" },
          ]}
          value={view}
          onChange={(visualizacao) => save({ visualizacao })}
        />
      ) : null}
      {renderPreview(480)}

      {canUpdate ? (
        <>
          <SectionTitle>Conteúdo</SectionTitle>
          <PickerField
            label="Gerar para"
            options={[
              { id: "atual", name: "Somente este processo" },
              { id: "todos", name: "Todos os processos" },
            ]}
            value={[gerarPara]}
            onChange={(ids) => ids[0] && save({ gerarPara: ids[0] as MapeadorGerarPara })}
          />
          <Row wrap>
            <Button title="Editar textos" compact icon="pencil-outline" variant="secondary" onPress={() => setSheet("texts")} />
            <Button title="Detalhes da inscrição" compact icon="list-outline" variant="secondary" onPress={() => setSheet("details")} />
          </Row>
          <Muted>A largura e a quebra de linha de cada campo são ajustadas no campo, na aba Mapeamento.</Muted>

          <SectionTitle>Aparência</SectionTitle>
          {can.readThemes ? (
            <>
              <PickerField
                label="Tema"
                options={selectable.map((t) => ({ id: t.id, name: t.nome }))}
                value={config.temaId ? [config.temaId] : []}
                onChange={(ids) => {
                  const theme = list.find((t) => t.id === ids[0])
                  void save(theme ? themeConfig(theme) : { temaId: null })
                }}
                placeholder="Padrão"
                clearable
              />
              <Row wrap>
                {can.updateThemes && activeTheme ? (
                  <Button title="Editar tema atual" compact variant="ghost" icon="pencil-outline" onPress={() => setThemeEditor(activeTheme)} />
                ) : null}
                {can.createThemes ? (
                  <Button title="Criar novo tema" compact variant="ghost" icon="add" onPress={() => setThemeEditor("new")} />
                ) : null}
              </Row>
            </>
          ) : null}
          <ColorSetting label="Cor da marca" value={config.corMarca || defaultTheme?.config.corMarca || "#0CC1AA"} onChange={(corMarca) => save({ corMarca })} />
          <ColorSetting label="Cor da barra" value={config.corBarra || defaultTheme?.config.corBarra || "#0AA392"} onChange={(corBarra) => save({ corBarra })} />
          <UploadField label="Logo" kind="logo" value={config.logoUrl} onChange={(logoUrl) => save({ logoUrl })} />
          <UploadField
            label="Imagem de fundo"
            kind="background"
            hint="Recomendado: pelo menos 1600×1000px, paisagem"
            value={config.bgImageUrl}
            onChange={(bgImageUrl) => save({ bgImageUrl })}
          />
        </>
      ) : null}

      <SectionTitle>Exportar</SectionTitle>
      <SegmentedControl
        options={[
          { value: "desktop", label: "Desktop" },
          { value: "mobile", label: "Mobile" },
        ]}
        value={exportView}
        onChange={(exportVisualizacao) => canUpdate && save({ exportVisualizacao })}
      />
      <Row wrap>
        <Button title="Exportar PDF" compact icon="document-outline" variant="secondary" loading={exporting === "pdf"} disabled={!!exporting} onPress={() => run("pdf")} />
        <Button title="Baixar .html" compact icon="download-outline" loading={exporting === "html"} disabled={!!exporting} onPress={() => run("html")} />
      </Row>

      {themeEditor ? (
        <ThemeSheet
          theme={themeEditor === "new" ? null : themeEditor}
          onClose={() => setThemeEditor(null)}
          onSaved={(theme) => {
            setThemeEditor(null)
            void client.invalidateQueries({ queryKey: ["rpc", "mapeador", "mapeador.themes"] })
            // Editing "Padrão" while no theme is chosen must not select it: the preview reads it live.
            if (theme.nome === "Padrão" && !config.temaId) {
              void client.invalidateQueries({ queryKey: ["rpc", "mapeador", "mapeador.exportPrototype"] })
              return
            }
            void save(themeConfig(theme))
          }}
        />
      ) : null}
      {sheet === "texts" ? (
        <TextsSheet
          texts={config.textos ?? {}}
          onClose={() => setSheet(null)}
          onSave={(textos) => {
            setSheet(null)
            void save({ textos })
          }}
        />
      ) : null}
      {sheet === "details" ? (
        <DetailsSheet
          value={config.detalhesInscricao}
          onClose={() => setSheet(null)}
          onSave={(detalhesInscricao) => {
            setSheet(null)
            void save({ detalhesInscricao })
          }}
        />
      ) : null}
      <Modal visible={fullScreen} animationType="slide" onRequestClose={() => setFullScreen(false)}>
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === "ios" ? insets.top : 0 }}>
          <Row style={{ justifyContent: "flex-end", paddingHorizontal: spacing.md }}>
            <IconButton icon="close" label="Fechar prévia" onPress={() => setFullScreen(false)} />
          </Row>
          {renderPreview()}
        </View>
      </Modal>
    </View>
  )
}

/** Saves only a complete color, so typing a hex code does not write on every key. */
function ColorSetting({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <ColorField
      label={label}
      value={draft ?? value}
      onChange={(color) => {
        if (!/^#[0-9a-f]{6}$/i.test(color)) return setDraft(color)
        setDraft(null)
        onChange(color)
      }}
    />
  )
}

function TextsSheet({
  texts,
  onSave,
  onClose,
}: {
  texts: Record<string, string>
  onSave: (texts: Record<string, string>) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(texts)
  return (
    <SheetModal visible title="Editar textos" onClose={onClose} applyLabel="Salvar" onApply={() => onSave(draft)}>
      {TEXTS.map(([key, fallback, label]) => (
        <TextField key={key} label={label} value={draft[key] ?? ""} placeholder={fallback} onChangeText={(v) => setDraft({ ...draft, [key]: v })} />
      ))}
    </SheetModal>
  )
}

function DetailsSheet({
  value,
  onSave,
  onClose,
}: {
  value: MapeadorPrototipoConfig["detalhesInscricao"]
  onSave: (value: MapeadorPrototipoConfig["detalhesInscricao"]) => void
  onClose: () => void
}) {
  const [listLabel, setListLabel] = useState(value?.minhasInscricoesLabel ?? "")
  const [title, setTitle] = useState(value?.titulo ?? "")
  const [fields, setFields] = useState<MapeadorDetalheCampo[]>(value?.campos?.length ? value.campos : DEFAULT_DETALHES_CAMPOS)
  const set = (id: string, p: Partial<MapeadorDetalheCampo>) => setFields((list) => list.map((f) => (f.id === id ? { ...f, ...p } : f)))

  return (
    <SheetModal
      visible
      title="Detalhes da inscrição"
      onClose={onClose}
      applyLabel="Salvar"
      onApply={() => onSave({ titulo: title, minhasInscricoesLabel: listLabel, campos: fields })}
    >
      <TextField label="Label da lista de inscrições" value={listLabel} onChangeText={setListLabel} placeholder="Minhas inscrições" />
      <TextField label="Título do bloco" value={title} onChangeText={setTitle} placeholder="Detalhes da inscrição" />
      {fields.map((field, i) => (
        <Card key={field.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Body>{field.alias || field.nome}</Body>
            </View>
            {i ? <IconButton icon="arrow-up" label="Subir campo" onPress={() => setFields((list) => move(list, i, -1))} /> : null}
            <IconButton icon="trash-outline" label="Remover campo" onPress={() => setFields((list) => list.filter((f) => f.id !== field.id))} />
          </Row>
          <TextField label="Nome campo" value={field.nome} onChangeText={(nome) => set(field.id, { nome })} />
          <PickerField
            label="Tipo"
            options={Object.entries(MAPEADOR_DETALHE_CAMPO_TIPO_LABELS).map(([id, name]) => ({ id, name }))}
            value={[field.tipo]}
            onChange={(ids) => ids[0] && set(field.id, { tipo: ids[0] as MapeadorDetalheCampoTipo })}
          />
          <TextField label="Alias" value={field.alias ?? ""} onChangeText={(alias) => set(field.id, { alias })} />
          <TextField label="Valor de exemplo" value={field.valorExemplo ?? ""} onChangeText={(valorExemplo) => set(field.id, { valorExemplo })} />
        </Card>
      ))}
      <Button
        title="Adicionar campo"
        compact
        variant="secondary"
        icon="add"
        onPress={() => setFields((list) => [...list, { id: uuid(), nome: "Novo campo", tipo: "consulta", alias: "", valorExemplo: "" }])}
      />
    </SheetModal>
  )
}
