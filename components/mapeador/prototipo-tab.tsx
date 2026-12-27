"use client"

import { useEffect, useMemo, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/lib/toast"
import { Download, ExternalLink, FileText, Loader2, Pencil, Ruler, TriangleAlert } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { CollapsibleSection } from "@/components/mapeador/collapsible-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { updateMapeadorPrototipoConfig, updateMapeadorEtapa, listMapeadorProjetosCompletos } from "@/actions/mapeador"
import { exportMapeadorPrototipoHtml } from "@/actions/mapeador-export"
import { listMapeadorTemas, checkClienteIdentidadeTema } from "@/actions/mapeador-tema"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useMapeadorStore } from "@/store/mapeador.store"
import { cn } from "@/lib/utils"
import { ImageInput } from "@/components/mapeador/image-input"
import { PrototipoPreview } from "@/components/mapeador/prototipo/prototipo-preview"
import { PrototipoNavbar } from "@/components/mapeador/prototipo/prototipo-navbar"
import { TemaEditorDialog } from "@/components/mapeador/prototipo/tema-editor-dialog"
import { DetalhesCamposEditor } from "@/components/mapeador/prototipo/detalhes-campos-editor"
import { buildScreens } from "@/components/mapeador/prototipo/screens"
import { prototipoCss } from "@/components/mapeador/prototipo/styles"
import {
  updateCampoDeep,
  DEFAULT_DETALHES_CAMPOS,
  type MapeadorCampo,
  type MapeadorCampoLargura,
  type MapeadorGerarPara,
  type MapeadorProjetoDTO,
  type MapeadorTemaDTO,
} from "@/types/mapeador"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Field, FieldLabel } from "@/components/ui/field"

function isVoltarButton(label: string) {
  return /voltar/i.test(label)
}

function downloadText(text: string, fileName: string, mime: string) {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

export function PrototipoTab() {
  const projeto = useMapeadorStore((s) => s.projeto)!
  const patchPrototipoConfig = useMapeadorStore((s) => s.patchPrototipoConfig)
  const setCamposPorEtapa = useMapeadorStore((s) => s.setCamposPorEtapa)

  const config = projeto.prototipoConfig
  const gerarPara: MapeadorGerarPara = config.gerarPara ?? "atual"
  const exportVisualizacao = config.exportVisualizacao ?? "desktop"

  const [temas, setTemas] = useState<MapeadorTemaDTO[]>([])
  // The org's editable baseline appearance (auto-created server-side) — kept out of the "Tema"
  // dropdown's own list (it already has a "Padrão" option meaning "no tema applied") and instead
  // used as the fallback wherever a color hasn't been set, plus as the target of the edit button
  // next to that dropdown when nothing else is selected.
  const temaPadrao = temas.find((t) => t.nome === "Padrão") ?? null
  const temasSelecionaveis = temas.filter((t) => t.id !== temaPadrao?.id)
  const temaAtivo = config.temaId ? (temas.find((t) => t.id === config.temaId) ?? null) : temaPadrao
  const [temaDialogOpen, setTemaDialogOpen] = useState(false)
  const [editingTema, setEditingTema] = useState<MapeadorTemaDTO | null>(null)
  const [siblingProjetos, setSiblingProjetos] = useState<MapeadorProjetoDTO[] | null>(null)
  const [loadingSiblings, setLoadingSiblings] = useState(false)
  const [adjustMode, setAdjustMode] = useState(false)
  const [editingTextos, setEditingTextos] = useState(false)
  const [screenIndex, setScreenIndex] = useState(0)
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [exporting, setExporting] = useState<"html" | "pdf" | null>(null)
  const [clienteIdentidade, setClienteIdentidade] = useState<{ clienteNome: string; mudou: boolean } | null>(null)

  useEffect(() => {
    listMapeadorTemas().then(setTemas)
  }, [])

  useEffect(() => {
    if (config.origem !== "cliente" || !config.clienteId) return
    let cancelled = false
    checkClienteIdentidadeTema(config).then((result) => {
      if (!cancelled) setClienteIdentidade(result)
    })
    return () => {
      cancelled = true
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- só a identidade visual; o resto do config consultaria o servidor a cada ajuste
  }, [config.origem, config.clienteId, config.corMarca, config.logoUrl, config.bgImageUrl])

  // origem/clienteId gate this instead of resetting clienteIdentidade to null in the effect above
  // (setState synchronously inside an effect body triggers a lint error for cascading renders).
  const showClienteIdentidadeAviso = config.origem === "cliente" && !!config.clienteId && clienteIdentidade?.mudou

  useEffect(() => {
    let cancelled = false

    async function load() {
      setScreenIndex(0)
      if (gerarPara !== "todos") {
        setSiblingProjetos(null)
        return
      }
      setLoadingSiblings(true)
      const all = await listMapeadorProjetosCompletos()
      if (cancelled) return
      setSiblingProjetos(all)
      setLoadingSiblings(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [gerarPara])

  const projetos = useMemo(() => {
    if (gerarPara === "todos" && siblingProjetos) {
      // Keep the currently-edited project's live (unsaved-to-disk-yet) state in sync in the list.
      return siblingProjetos.map((p) => (p.id === projeto.id ? projeto : p))
    }
    return [projeto]
  }, [gerarPara, siblingProjetos, projeto])

  const screens = useMemo(() => buildScreens(projetos), [projetos])

  const screen = screens[Math.min(screenIndex, screens.length - 1)]

  function saveConfig(patch: Partial<typeof config>) {
    patchPrototipoConfig(patch)
    updateMapeadorPrototipoConfig(projeto.id, { ...config, ...patch }).then((result) => {
      if (!result.success) toast.error(result.error || "Erro ao salvar configuração do protótipo")
    })
  }

  function setValue(campoId: string, value: unknown) {
    setValues((prev) => ({ ...prev, [campoId]: value }))
  }

  function goTo(index: number) {
    setScreenIndex(Math.max(0, Math.min(screens.length - 1, index)))
  }

  function handleBotaoClick(campo: MapeadorCampo) {
    if (isVoltarButton(campo.label)) return goTo(screenIndex - 1)
    // Required fields are highlighted (via `largura`/`obrigatorio`) but never block navigation.
    goTo(screenIndex + 1)
  }

  function handleLarguraChange(campoId: string, largura: MapeadorCampoLargura) {
    if (screen.kind !== "form" || screen.projetoIndex !== projetos.indexOf(projeto)) return
    const etapa = projeto.etapas[screen.etapaIndex]
    if (!etapa) return
    const nextCampos = etapa.camposPorEtapa.map((passo) => ({
      ...passo,
      campos: updateCampoDeep(passo.campos, campoId, { largura }),
    }))
    setCamposPorEtapa(etapa.id, nextCampos)
    updateMapeadorEtapa(etapa.id, projeto.id, { camposPorEtapa: nextCampos }).then((result) => {
      if (!result.success) toast.error(result.error || "Erro ao salvar largura do campo")
    })
  }

  function handleNovaLinhaChange(campoId: string, novaLinha: boolean) {
    if (screen.kind !== "form" || screen.projetoIndex !== projetos.indexOf(projeto)) return
    const etapa = projeto.etapas[screen.etapaIndex]
    if (!etapa) return
    const nextCampos = etapa.camposPorEtapa.map((passo) => ({
      ...passo,
      campos: updateCampoDeep(passo.campos, campoId, { novaLinha }),
    }))
    setCamposPorEtapa(etapa.id, nextCampos)
    updateMapeadorEtapa(etapa.id, projeto.id, { camposPorEtapa: nextCampos }).then((result) => {
      if (!result.success) toast.error(result.error || "Erro ao salvar layout do campo")
    })
  }

  function handleTextoChange(id: string, value: string) {
    saveConfig({ textos: { ...(config.textos ?? {}), [id]: value } })
  }

  function handleDetalhesInscricaoChange(patch: Partial<NonNullable<typeof config.detalhesInscricao>>) {
    saveConfig({ detalhesInscricao: { ...config.detalhesInscricao, ...patch } })
  }

  async function handleExportHtml() {
    setExporting("html")
    try {
      const result = await exportMapeadorPrototipoHtml(projeto.id, gerarPara)
      if (!result.success) return toast.error(result.error || "Erro ao gerar HTML")
      downloadText(result.html, result.fileName, "text/html")
    } finally {
      setExporting(null)
    }
  }

  async function handleExportPdf() {
    setExporting("pdf")
    try {
      // jspdf is only downloaded when the user actually exports.
      const { exportPrototipoPdf } = await import("@/components/mapeador/prototipo/export-pdf")
      exportPrototipoPdf(projetos, exportVisualizacao === "mobile" ? "portrait" : "landscape")
    } finally {
      setExporting(null)
    }
  }

  function handleOpenNewTab() {
    window.open(`/operations/projects/mapper/${projeto.id}/prototipo/preview?gerarPara=${gerarPara}`, "_blank")
  }

  return (
    <div className="space-y-4">
      {showClienteIdentidadeAviso && (
        <Alert variant="warning">
          <TriangleAlert />
          <AlertTitle>Identidade visual do cliente foi alterada</AlertTitle>
          <AlertDescription>
            A identidade visual adicionada no protótipo, buscada do cliente &quot;{clienteIdentidade.clienteNome}&quot;, foi alterada no cadastro do cliente. Caso queira
            utilizar a nova identidade visual, será necessário adicionar um novo tema ao protótipo.
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent className="space-y-4 py-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Conteúdo</p>
            <div className="flex flex-wrap items-end gap-4">
              <Field>
                <FieldLabel className="text-xs text-muted-foreground">Gerar para</FieldLabel>
                <Select
                  items={[
                    { value: "atual", label: "Somente este processo" },
                    { value: "todos", label: "Todos os processos" },
                  ]}
                  value={gerarPara}
                  onValueChange={(v) => saveConfig({ gerarPara: v as MapeadorGerarPara })}
                >
                  <SelectTrigger className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="atual">Somente este processo</SelectItem>
                    <SelectItem value="todos">Todos os processos</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Visualização</Label>
                <div className="flex overflow-hidden rounded-md border">
                  <button
                    className={cn("px-3 py-1 text-sm", (config.visualizacao ?? "desktop") === "desktop" ? "bg-primary text-primary-foreground" : "bg-background")}
                    onClick={() => saveConfig({ visualizacao: "desktop" })}
                  >
                    Desktop
                  </button>
                  <button
                    className={cn("px-3 py-1 text-sm", config.visualizacao === "mobile" ? "bg-primary text-primary-foreground" : "bg-background")}
                    onClick={() => saveConfig({ visualizacao: "mobile" })}
                  >
                    Mobile
                  </button>
                </div>
              </div>
              <Button
                variant={adjustMode ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setAdjustMode((v) => !v)
                  setEditingTextos(false)
                }}
              >
                <Ruler className="h-4 w-4" /> Ajustar layout
              </Button>
              <Button
                variant={editingTextos ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setEditingTextos((v) => !v)
                  setAdjustMode(false)
                }}
              >
                <Pencil className="h-4 w-4" /> Editar textos
              </Button>
            </div>
            {(adjustMode || editingTextos) && (
              <p className="mt-2 text-xs text-muted-foreground">
                {adjustMode
                  ? "Modo de ajuste ativo: clique em um campo na prévia abaixo e escolha a largura, de 1 a 12 colunas (12 = linha inteira)."
                  : 'Modo de edição de texto ativo: clique em um texto fixo da prévia (ex. "AVANÇAR", título do Portal do candidato) para reescrevê-lo.'}
              </p>
            )}
          </div>

          <CollapsibleSection title="Detalhes da inscrição" defaultOpen>
            <div className="flex flex-wrap items-end gap-4">
              <div className="min-w-[220px] flex-1 space-y-1">
                <Label className="text-xs text-muted-foreground">Label da lista de inscrições</Label>
                <Input
                  value={config.detalhesInscricao?.minhasInscricoesLabel ?? ""}
                  onChange={(e) => handleDetalhesInscricaoChange({ minhasInscricoesLabel: e.target.value })}
                  placeholder="Minhas inscrições"
                />
              </div>
              <div className="min-w-[220px] flex-1 space-y-1">
                <Label className="text-xs text-muted-foreground">Título do bloco</Label>
                <Input
                  value={config.detalhesInscricao?.titulo ?? ""}
                  onChange={(e) => handleDetalhesInscricaoChange({ titulo: e.target.value })}
                  placeholder="Detalhes da inscrição"
                />
              </div>
            </div>
            <div className="mt-3">
              <DetalhesCamposEditor
                campos={config.detalhesInscricao?.campos?.length ? config.detalhesInscricao.campos : DEFAULT_DETALHES_CAMPOS}
                onChange={(campos) => handleDetalhesInscricaoChange({ campos })}
              />
            </div>
          </CollapsibleSection>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Aparência</p>
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Tema</Label>
                <div className="flex items-center gap-1">
                  <Select
                    items={[{ value: "__none__", label: "Padrão" }, ...temasSelecionaveis.map((t) => ({ value: t.id, label: t.nome })), { value: "__new__", label: "+ Criar novo tema" }]}
                    value={config.temaId ?? "__none__"}
                    onValueChange={(v) => {
                      if (v === "__new__") {
                        setEditingTema(null)
                        setTemaDialogOpen(true)
                        return
                      }
                      const temaId = v === "__none__" ? null : (v as string)
                      const tema = temas.find((t) => t.id === temaId)
                      saveConfig({
                        temaId,
                        ...(tema
                          ? {
                              corMarca: tema.config.corMarca,
                              corBarra: tema.config.corBarra,
                              logoUrl: tema.config.logoUrl,
                              bgImageUrl: tema.config.bgImageUrl,
                              origem: tema.config.origem,
                              clienteId: tema.config.clienteId,
                            }
                          : {}),
                      })
                    }}
                  >
                    <SelectTrigger className="w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Padrão</SelectItem>
                      {temasSelecionaveis.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.nome}
                        </SelectItem>
                      ))}
                      <SelectItem value="__new__">+ Criar novo tema</SelectItem>
                    </SelectContent>
                  </Select>
                  <WithTooltip label="Editar tema atual" disabledSafe>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={!temaAtivo}
                      aria-label="Editar tema atual"
                      onClick={() => {
                        setEditingTema(temaAtivo)
                        setTemaDialogOpen(true)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </WithTooltip>
                </div>
              </div>
              <Field>
                <FieldLabel className="text-xs text-muted-foreground">Cor da marca</FieldLabel>
                <Input type="color" value={config.corMarca || temaPadrao?.config.corMarca || "#0CC1AA"} onChange={(e) => saveConfig({ corMarca: e.target.value })} className="w-full" />
              </Field>
              <Field>
                <FieldLabel className="text-xs text-muted-foreground">Cor da barra</FieldLabel>
                <Input type="color" value={config.corBarra || temaPadrao?.config.corBarra || "#0AA392"} onChange={(e) => saveConfig({ corBarra: e.target.value })} className="w-full" />
              </Field>
              <ImageInput label="Logo" value={config.logoUrl} onChange={(url) => saveConfig({ logoUrl: url })} kind="logo" />
              <ImageInput label="Imagem de fundo" value={config.bgImageUrl} onChange={(url) => saveConfig({ bgImageUrl: url })} hint="Recomendado: pelo menos 1600×1000px, paisagem" kind="background" />
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Exportar</p>
            <div className="flex flex-wrap items-center gap-2">
              <Select items={[{ value: "desktop", label: "Desktop" }, { value: "mobile", label: "Mobile" }]} value={exportVisualizacao} onValueChange={(v) => saveConfig({ exportVisualizacao: v as "desktop" | "mobile" })}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="desktop">Desktop</SelectItem>
                  <SelectItem value="mobile">Mobile</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={handleOpenNewTab}>
                <ExternalLink className="h-4 w-4" /> Abrir em nova aba
              </Button>
              <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={exporting !== null}>
                {exporting === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Exportar PDF
              </Button>
              <Button size="sm" onClick={handleExportHtml} disabled={exporting !== null}>
                {exporting === "html" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Baixar .html
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {loadingSiblings ? (
        <div className="flex justify-center py-6" role="status" aria-label="Carregando protótipo">
          <Skeleton className="h-[480px] w-full max-w-sm rounded-3xl" />
        </div>
      ) : (
        <div className="flex justify-center">
          <div
            className={cn(
              "mapeador-proto flex max-h-[75vh] flex-col overflow-hidden rounded-lg border shadow-sm transition-all",
              config.visualizacao === "mobile" ? "w-[390px] max-w-full" : "w-full"
            )}
            data-visualizacao={config.visualizacao ?? "desktop"}
            style={
              {
                "--brand": config.corMarca || temaPadrao?.config.corMarca || "#0CC1AA",
                "--bar": config.corBarra || temaPadrao?.config.corBarra || "#0AA392",
              } as React.CSSProperties
            }
          >
            <style dangerouslySetInnerHTML={{ __html: prototipoCss(".mapeador-proto") }} />
            <PrototipoPreview
              screen={screen}
              projetos={projetos}
              values={values}
              errors={new Set()}
              setValue={setValue}
              onBotaoClick={handleBotaoClick}
              onAdvanceFromPortal={() => goTo(screenIndex + 1)}
              logoUrl={config.logoUrl}
              bgImageUrl={config.bgImageUrl}
              textos={config.textos ?? {}}
              onTextoChange={handleTextoChange}
              editingTextos={editingTextos}
              detalhesInscricao={config.detalhesInscricao}
              adjustMode={adjustMode}
              onLarguraChange={handleLarguraChange}
              onNovaLinhaChange={handleNovaLinhaChange}
            />
            <PrototipoNavbar screens={screens} screenIndex={screenIndex} projetos={projetos} onJump={goTo} />
          </div>
        </div>
      )}

      <TemaEditorDialog
        open={temaDialogOpen}
        onOpenChange={setTemaDialogOpen}
        tema={editingTema}
        onSaved={(tema) => {
          setTemas((prev) => {
            const exists = prev.some((t) => t.id === tema.id)
            return exists ? prev.map((t) => (t.id === tema.id ? tema : t)) : [...prev, tema]
          })
          // Editing the "Padrão" tema while the project still has no tema explicitly chosen must
          // NOT set `temaId` — Padrão is excluded from the selectable list, so that id wouldn't
          // match any option — and the color fallbacks already read `temaPadrao.config` live, so
          // the edit takes effect immediately without copying anything into this project's config.
          if (tema.nome === "Padrão" && !config.temaId) return
          saveConfig({
            temaId: tema.id,
            corMarca: tema.config.corMarca,
            corBarra: tema.config.corBarra,
            logoUrl: tema.config.logoUrl,
            bgImageUrl: tema.config.bgImageUrl,
            origem: tema.config.origem,
            clienteId: tema.config.clienteId,
          })
        }}
      />
    </div>
  )
}
