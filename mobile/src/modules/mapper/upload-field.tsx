/** Logo / background of the prototype: the picked image is uploaded at once, like the web's input. */
import { useState } from "react"
import { ActivityIndicator, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc } from "@/api/rpc"
import { ImageField, imageBodyValue } from "@/components/image-field"
import { useToast } from "@/components/toast"
import { useTheme } from "@/theme/theme"

export function UploadField({
  label,
  kind,
  value,
  hint,
  onChange,
}: {
  label: string
  kind: "logo" | "background"
  value: string | null | undefined
  hint?: string
  onChange: (url: string | null) => void
}) {
  const { colors } = useTheme()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const change = async (picked: unknown) => {
    if (!picked) return onChange(null)
    setBusy(true)
    try {
      const { url } = await rpc<{ url: string }>("mapeador.uploadImage", { file: imageBodyValue(picked), kind })
      onChange(url)
    } catch (error) {
      toast(errorMessage(error), "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <View>
      <ImageField
        label={label}
        value={value ?? ""}
        onChange={change}
        hint={hint}
        accept={["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/gif"]}
        maxBytes={(kind === "logo" ? 5 : 10) * 1024 * 1024}
      />
      {busy ? <ActivityIndicator color={colors.primary} /> : null}
    </View>
  )
}
