/**
 * Preview and exports of a generated result (the web's buttons): the server renders it with the
 * web's own renderers; the app shows the HTML or hands the file to the share sheet.
 */
import * as Clipboard from "expo-clipboard"
import { useState } from "react"
import { Modal, Platform, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { useToast } from "@/components/toast"
import { Button, Row } from "@/components/ui"
import { WebPreview } from "@/components/web-preview"
import { shareBase64, shareHtmlAsPdf, shareText } from "@/lib/files"
import { font, spacing, useTheme } from "@/theme/theme"

type Rendered = { name: string; text?: string; base64?: string }
export type RenderKind = "doc" | "overview" | "logic" | "sql"
type Action = "preview" | "pdf" | "docx" | "md" | "html" | "copy"

/** The exported page's own "Gerar PDF" and "Baixar HTML" need a browser; the app has its buttons. */
const HIDE_BROWSER_BUTTONS = "<style>#btn-print,#btn-save{display:none!important}</style>"

export function DocActions({
  kind,
  input,
  formats = ["preview", "pdf", "docx", "md", "html", "copy"],
}: {
  kind: RenderKind
  /** Built on demand: results can be large. */
  input: () => unknown
  formats?: Action[]
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const [busy, setBusy] = useState<Action | null>(null)
  const [html, setHtml] = useState<string | null>(null)

  const run = async (action: Action) => {
    setBusy(action)
    try {
      const format = action === "preview" || action === "pdf" ? "html" : action === "copy" ? "md" : action
      const file = await rpcWithTimeout<Rendered>(120_000, "rubeus.render", kind, format, input())
      if (action === "preview") setHtml((file.text ?? "").replace("</head>", `${HIDE_BROWSER_BUTTONS}</head>`))
      else if (action === "pdf") await shareHtmlAsPdf(file.text ?? "", file.name)
      else if (action === "copy") {
        await Clipboard.setStringAsync(file.text ?? "")
        toast("Copiado")
      } else if (file.base64) await shareBase64(file.base64, file.name)
      else await shareText(file.text ?? "", file.name)
    } catch (e) {
      toast(errorMessage(e), "error")
    } finally {
      setBusy(null)
    }
  }

  const LABELS: Record<Action, string> = { preview: "Visualizar", pdf: ".pdf", docx: ".docx", md: ".md", html: ".html", copy: "Copiar" }

  return (
    <>
      <Row wrap gap={spacing.sm}>
        {formats.map((action) => (
          <Button
            key={action}
            title={LABELS[action]}
            compact
            variant={action === "preview" ? "primary" : "secondary"}
            loading={busy === action}
            disabled={busy !== null}
            onPress={() => void run(action)}
          />
        ))}
      </Row>
      <Modal
        visible={html !== null}
        animationType="slide"
        presentationStyle={Platform.OS === "ios" ? "pageSheet" : undefined}
        onRequestClose={() => setHtml(null)}
      >
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === "android" ? insets.top : 0 }}>
          <Pressable onPress={() => setHtml(null)} accessibilityRole="button" style={{ padding: spacing.lg }}>
            <Text style={[font.body, { color: colors.primary }]}>Fechar</Text>
          </Pressable>
          {html !== null ? <WebPreview html={html} /> : null}
        </View>
      </Modal>
    </>
  )
}
