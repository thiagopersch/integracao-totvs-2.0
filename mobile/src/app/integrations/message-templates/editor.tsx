/** Template builder (web message-templates/new and [id]). */
import * as Clipboard from "expo-clipboard"
import { useQuery } from "@tanstack/react-query"
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Modal, Platform, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { errorMessage } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Button, Card, Muted, Row, Screen, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { WebPreview } from "@/components/web-preview"
import { BlockList, type Block } from "@/modules/integrations/blocks"
import { Loaded } from "@/modules/integrations/shared"
import { CHANNELS, EVENTS, SCOPES } from "@/modules/integrations/templates"
import { font, spacing, useTheme } from "@/theme/theme"

type Attachment = { type: "DEMANDS_XLSX" | "CONTRACT_USAGE_XLSX"; fileName: string }
type Form = {
  name: string
  channel: string
  event: string
  scope: string
  subject: string
  content: Block[]
  attachments: Attachment[]
  emailWidth: number
  bodyText: string
  isActive: boolean
}
type Defaults = { subject: string; content: Block[]; whatsapp: string }
type Groups = { id: string; label: string; fields: { key: string; label: string }[] }[]

export default function TemplateEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const query = useQuery({
    queryKey: ["message-template", id ?? "new"],
    gcTime: 0,
    queryFn: async (): Promise<Form> => {
      if (id) {
        const t = await rpc<Form | null>("messageTemplates.get", id)
        if (!t) throw new Error("Template não encontrado")
        return { ...t, content: t.content ?? [], attachments: t.attachments ?? [], bodyText: t.bodyText ?? "", subject: t.subject ?? "" }
      }
      const d = await rpc<Defaults>("messageTemplates.defaults", "CONTRACT_USAGE", "PER_CLIENT")
      return { name: "", channel: "EMAIL", event: "CONTRACT_USAGE", scope: "PER_CLIENT", subject: d.subject, content: d.content, attachments: [], emailWidth: 600, bodyText: d.whatsapp, isActive: true }
    },
  })
  return <Loaded query={query}>{(data) => <Editor id={id} initial={data} />}</Loaded>
}

function Editor({ id, initial }: { id?: string; initial: Form }) {
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [html, setHtml] = useState<string | null>(null)
  const [withExamples, setWithExamples] = useState(true)
  const toast = useToast()
  const { can } = useSession()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const variables = useRpc<Groups>("messageTemplates.variables", [form.event, form.scope])
  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }))
  const canSave = can("message_templates", id ? "update" : "create")
  const email = form.channel === "EMAIL"
  const allClientsAllowed = email && ["DEMAND_REPORT", "CONTRACT_USAGE"].includes(form.event)
  const attachment =
    form.event === "DEMAND_REPORT"
      ? ({ type: "DEMANDS_XLSX", label: "Anexar planilha de demandas (XLSX)", fileName: form.scope === "ALL_CLIENTS" ? "demandas-todos-os-clientes-{{periodSlug}}.xlsx" : "demandas-{{clientName}}-{{periodSlug}}.xlsx" } as const)
      : form.event === "CONTRACT_USAGE" && form.scope === "ALL_CLIENTS"
        ? ({ type: "CONTRACT_USAGE_XLSX", label: "Anexar planilha de consumo de horas (XLSX)", fileName: "consumo-de-horas-{{periodSlug}}.xlsx" } as const)
        : null
  const attached = form.attachments.find((a) => a.type === attachment?.type)

  /** Like the web: an untouched default content follows the event and scope. */
  const changeKind = async (event: string, scope: string) => {
    const nextScope = ["DEMAND_REPORT", "CONTRACT_USAGE"].includes(event) && email ? scope : "PER_CLIENT"
    patch({ event, scope: nextScope, attachments: [] })
    try {
      const [current, next] = await Promise.all([
        rpc<Defaults>("messageTemplates.defaults", form.event, form.scope),
        rpc<Defaults>("messageTemplates.defaults", event, nextScope),
      ])
      setForm((f) => ({
        ...f,
        subject: !f.subject || f.subject === current.subject ? next.subject : f.subject,
        content: JSON.stringify(f.content) === JSON.stringify(current.content) ? next.content : f.content,
        bodyText: !f.bodyText || f.bodyText === current.whatsapp ? next.whatsapp : f.bodyText,
      }))
    } catch (e) {
      toast(errorMessage(e), "error")
    }
  }

  const preview = async () => {
    try {
      const res = await rpc<{ html: string }>("messageTemplates.preview", { ...form, withExamples })
      setHtml(res.html)
    } catch (e) {
      toast(errorMessage(e), "error")
    }
  }

  const save = async () => {
    setBusy(true)
    try {
      const payload = { ...form, attachments: attachment ? form.attachments : [] }
      if (id) await rpc("messageTemplates.update", id, payload)
      else await rpc("messageTemplates.create", payload)
      toast("Template salvo")
      router.back()
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: id ? "Editar template" : "Novo template" }} />
      <Card>
        <TextField label="Nome" value={form.name} onChangeText={(name) => patch({ name })} maxLength={120} />
        <PickerField label="Canal" options={CHANNELS} value={[form.channel]} onChange={(v) => v[0] && patch({ channel: v[0], scope: v[0] === "EMAIL" ? form.scope : "PER_CLIENT" })} />
        <PickerField label="Evento" options={EVENTS} value={[form.event]} onChange={(v) => v[0] && void changeKind(v[0], form.scope)} />
        {allClientsAllowed ? (
          <PickerField label="Escopo" options={SCOPES} value={[form.scope]} onChange={(v) => v[0] && void changeKind(form.event, v[0])} />
        ) : null}
        <SwitchRow label="Ativo" value={form.isActive} onChange={(isActive) => patch({ isActive })} />
      </Card>
      {email ? (
        <>
          <Card>
            <TextField label="Assunto" value={form.subject} onChangeText={(subject) => patch({ subject })} maxLength={300} />
            <TextField label="Largura do e-mail (px)" value={String(form.emailWidth)} keyboardType="number-pad" onChangeText={(v) => patch({ emailWidth: Number(v.replace(/\D/g, "")) })} />
            {attachment ? (
              <>
                <SwitchRow
                  label={attachment.label}
                  value={!!attached}
                  onChange={(on) => patch({ attachments: on ? [{ type: attachment.type, fileName: attachment.fileName }] : [] })}
                />
                {attached ? <TextField label="Nome do arquivo" value={attached.fileName} autoCapitalize="none" onChangeText={(fileName) => patch({ attachments: [{ type: attached.type, fileName }] })} /> : null}
              </>
            ) : null}
          </Card>
          <SectionTitle>Conteúdo</SectionTitle>
          <BlockList blocks={form.content} root={form.content} onChange={(content) => patch({ content })} />
        </>
      ) : (
        <Card>
          <TextField label="Mensagem" value={form.bodyText} onChangeText={(bodyText) => patch({ bodyText })} multiline maxLength={4096} />
          <Muted>{form.bodyText.length}/4096 · *negrito*, _itálico_, ~riscado~</Muted>
        </Card>
      )}
      <Card>
        <SectionTitle>Variáveis (toque para copiar)</SectionTitle>
        {(variables.data ?? []).map((group) => (
          <View key={group.id} style={{ gap: spacing.sm }}>
            <Muted>{group.label}</Muted>
            <Row gap={spacing.sm} wrap>
              {group.fields.map((field) => (
                <Button key={field.key} title={field.label} compact variant="ghost" onPress={() => void Clipboard.setStringAsync(`{{${field.key}}}`).then(() => toast(`{{${field.key}}} copiado`))} />
              ))}
            </Row>
          </View>
        ))}
      </Card>
      <SwitchRow label="Pré-visualizar com dados de exemplo" value={withExamples} onChange={setWithExamples} />
      <Button title="Pré-visualizar" variant="secondary" onPress={() => void preview()} />
      {canSave ? <Button title="Salvar" loading={busy} onPress={() => void save()} /> : null}
      <Modal visible={html !== null} animationType="slide" presentationStyle={Platform.OS === "ios" ? "pageSheet" : undefined} onRequestClose={() => setHtml(null)}>
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === "android" ? insets.top : 0 }}>
          <Pressable onPress={() => setHtml(null)} accessibilityRole="button" style={{ padding: spacing.lg }}>
            <Text style={[font.body, { color: colors.primary }]}>Fechar</Text>
          </Pressable>
          {html !== null ? <WebPreview html={html} /> : null}
        </View>
      </Modal>
    </Screen>
  )
}
