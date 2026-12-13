/** Create or edit a prototype theme (web tema-editor-dialog). */
import { useState } from "react"
import { Image } from "react-native"

import { errorMessage, getApiBaseUrl } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { ColorField } from "@/components/color-field"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Muted, Row, SegmentedControl, TextField } from "@/components/ui"

import type { MapeadorTemaConfig, MapeadorTemaDTO } from "./types"
import { UploadField } from "./upload-field"

/** lib/mapeador/tema-defaults of the web. */
const DEFAULT_CONFIG: MapeadorTemaConfig = {
  corMarca: "#0CC1AA",
  corBarra: "#0AA392",
  campoCor: "rgba(0,0,0,.04)",
  campoRaio: 0,
  botaoCor: "#0CC1AA",
  botaoRaio: 5,
}

type Client = { id: string; name: string; image: string | null; background: string | null; color: string }

export const assetUri = (value: string) => (/^(https?:|data:)/.test(value) ? value : `${getApiBaseUrl() ?? ""}${value}`)

const identityOf = (client: Client) => ({
  corMarca: client.color,
  corBarra: client.color,
  botaoCor: client.color,
  logoUrl: client.image,
  bgImageUrl: client.background,
})

export function ThemeSheet({
  theme,
  onSaved,
  onClose,
}: {
  theme: MapeadorTemaDTO | null
  onSaved: (theme: MapeadorTemaDTO) => void
  onClose: () => void
}) {
  const toast = useToast()
  const [name, setName] = useState(theme?.nome ?? "")
  const [config, setConfig] = useState<MapeadorTemaConfig>(theme?.config ?? DEFAULT_CONFIG)
  const [saving, setSaving] = useState(false)
  const clients = useRpc<Client[]>("mapeador.themeClients").data ?? []
  const isDefault = theme?.nome === "Padrão"
  const origin = config.origem ?? "manual"
  const set = (p: Partial<MapeadorTemaConfig>) => setConfig((c) => ({ ...c, ...p }))

  const save = async () => {
    setSaving(true)
    try {
      let final = config
      // The client's registration is read again at the moment the theme is committed.
      if (config.origem === "cliente" && config.clienteId) {
        const client = await rpc<Client | null>("mapeador.clientIdentity", config.clienteId)
        if (client) final = { ...config, ...identityOf(client) }
      }
      const result = theme
        ? await rpc<{ data: MapeadorTemaDTO }>("mapeador.updateTheme", theme.id, { nome: name, config: final })
        : await rpc<{ data: MapeadorTemaDTO }>("mapeador.createTheme", name, final)
      onSaved(result.data)
    } catch (error) {
      toast(errorMessage(error), "error")
    } finally {
      setSaving(false)
    }
  }

  return (
    <SheetModal
      visible
      title={isDefault ? "Editar tema padrão" : theme ? "Editar tema" : "Criar novo tema"}
      onClose={onClose}
      applyLabel="Salvar tema"
      applyLoading={saving}
      applyDisabled={!name.trim()}
      onApply={save}
    >
      <TextField label="Nome do tema" value={name} onChangeText={setName} placeholder="Ex: UNISINOS" editable={!isDefault} />
      <Muted>Origem da identidade visual</Muted>
      <SegmentedControl
        options={[
          { value: "manual", label: "Anexar imagem agora" },
          { value: "cliente", label: "Cliente" },
        ]}
        value={origin}
        onChange={(next) => set(next === "manual" ? { origem: "manual", clienteId: null } : { origem: "cliente" })}
      />
      {origin === "cliente" ? (
        <>
          <PickerField
            label="Cliente"
            options={clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
            value={config.clienteId ? [config.clienteId] : []}
            onChange={(ids) => {
              const client = clients.find((c) => c.id === ids[0])
              if (client) set({ clienteId: client.id, ...identityOf(client) })
            }}
          />
          {config.clienteId ? (
            <>
              <Row>
                {config.logoUrl ? <Image source={{ uri: assetUri(config.logoUrl) }} style={{ width: 80, height: 40 }} resizeMode="contain" /> : null}
                {config.bgImageUrl ? <Image source={{ uri: assetUri(config.bgImageUrl) }} style={{ width: 80, height: 40 }} /> : null}
              </Row>
              <Muted>Cor, logo e imagem de fundo herdados do cliente selecionado.</Muted>
            </>
          ) : null}
        </>
      ) : (
        <>
          <ColorField label="Cor da marca" value={config.corMarca ?? ""} onChange={(corMarca) => set({ corMarca })} />
          <ColorField label="Cor da barra" value={config.corBarra ?? ""} onChange={(corBarra) => set({ corBarra })} />
          <ColorField label="Cor do botão" value={config.botaoCor ?? ""} onChange={(botaoCor) => set({ botaoCor })} />
        </>
      )}
      <TextField
        label="Raio da borda do botão (px)"
        keyboardType="number-pad"
        value={String(config.botaoRaio ?? 5)}
        onChangeText={(v) => set({ botaoRaio: Math.min(30, Number(v.replace(/\D/g, "")) || 0) })}
      />
      <TextField label="Cor de fundo do campo" value={config.campoCor ?? ""} onChangeText={(campoCor) => set({ campoCor })} placeholder="rgba(0,0,0,.04)" autoCapitalize="none" />
      <TextField
        label="Raio da borda do campo (px)"
        keyboardType="number-pad"
        value={String(config.campoRaio ?? 0)}
        onChangeText={(v) => set({ campoRaio: Math.min(30, Number(v.replace(/\D/g, "")) || 0) })}
      />
      {origin === "manual" ? (
        <>
          <UploadField label="Logo" kind="logo" value={config.logoUrl} onChange={(logoUrl) => set({ logoUrl })} />
          <UploadField
            label="Imagem de fundo"
            kind="background"
           
            hint="Recomendado: pelo menos 1600×1000px, paisagem"
            value={config.bgImageUrl}
            onChange={(bgImageUrl) => set({ bgImageUrl })}
          />
        </>
      ) : null}
    </SheetModal>
  )
}
