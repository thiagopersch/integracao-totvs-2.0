/**
 * Image upload of the web's ImageUploadPreview (client logo, favicon, background): shows the stored
 * image or the picked one, and sends a picked file as `{ __file }` — the server turns it into the
 * File the action's saveImageUpload reads. Removing sends "" (the web's remove).
 */
import { Ionicons } from "@expo/vector-icons"
import * as ImagePicker from "expo-image-picker"
import { Alert, Image, View } from "react-native"

import { getApiBaseUrl } from "@/api/client"
import { Button, FieldLabel, FieldMessage, Row } from "@/components/ui"
import { radius, spacing, useTheme } from "@/theme/theme"

export type UploadValue = { __file: { name: string; type: string; base64: string }; uri: string }

const isUpload = (value: unknown): value is UploadValue =>
  !!value && typeof value === "object" && "__file" in (value as object)

/** Stored path ("/uploads/…") or absolute URL → what <Image> can load. */
function imageUri(value: unknown): string | null {
  if (isUpload(value)) return value.uri
  if (typeof value !== "string" || !value) return null
  if (/^(https?:|data:)/.test(value)) return value
  const base = getApiBaseUrl()
  return base ? `${base}${value.startsWith("/") ? value : `/${value}`}` : null
}

export function ImageField({
  label,
  value,
  onChange,
  hint,
  error,
  accept = ["image/jpeg", "image/png", "image/webp"],
  maxBytes = 2 * 1024 * 1024,
}: {
  label: string
  value: unknown
  onChange: (value: unknown) => void
  hint?: string
  error?: string
  accept?: string[]
  maxBytes?: number
}) {
  const { colors } = useTheme()
  const uri = imageUri(value)

  const pick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.9 })
    const asset = result.canceled ? null : result.assets[0]
    if (!asset?.base64) return
    const type = asset.mimeType ?? "image/jpeg"
    if (!accept.includes(type)) {
      Alert.alert("Formato não aceito", `Use ${accept.map((t) => t.split("/")[1].toUpperCase()).join(", ")}.`)
      return
    }
    const size = asset.fileSize ?? Math.floor((asset.base64.length * 3) / 4)
    if (size > maxBytes) {
      Alert.alert("Arquivo grande demais", `O limite é de ${Math.round(maxBytes / 1024 / 1024)} MB.`)
      return
    }
    const name = asset.fileName ?? `imagem.${type.split("/")[1] ?? "jpg"}`
    onChange({ __file: { name, type, base64: asset.base64 }, uri: asset.uri })
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <FieldLabel label={label} />
      <Row gap={spacing.md}>
        <View
          style={{
            width: 96,
            height: 64,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.input,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {uri ? (
            <Image source={{ uri }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
          ) : (
            <Ionicons name="image-outline" size={24} color={colors.muted} />
          )}
        </View>
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Button
            title={uri ? "Trocar imagem" : "Escolher imagem"}
            icon="images-outline"
            variant="secondary"
            compact
            onPress={pick}
          />
          {uri ? (
            <Button title="Remover" icon="trash-outline" variant="ghost" compact onPress={() => onChange("")} />
          ) : null}
        </View>
      </Row>
      {error ? <FieldMessage text={error} error /> : hint ? <FieldMessage text={hint} /> : null}
    </View>
  )
}

/** The body value of an image field: the upload without its local preview URI. */
export function imageBodyValue(value: unknown): unknown {
  return isUpload(value) ? { __file: value.__file } : value
}
