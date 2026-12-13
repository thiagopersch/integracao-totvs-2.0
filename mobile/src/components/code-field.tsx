/**
 * Code editor of the app (SQL of sentences, SOAP XML, JSON of templates): monospace, no
 * autocorrect/capitalization, horizontal scroll for long lines, line count. The web uses a full code
 * editor; on the phone a plain monospace field edits the same text without mangling it.
 */
import { Ionicons } from "@expo/vector-icons"
import * as Clipboard from "expo-clipboard"
import { useState } from "react"
import { Platform, Pressable, ScrollView, TextInput, View } from "react-native"

import { font, radius, spacing, useTheme } from "@/theme/theme"

import { FieldLabel, FieldMessage, Muted, Row, tap } from "./ui"

const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" })

export function CodeField({
  label,
  value,
  onChange,
  language,
  error,
  required,
  readOnly,
  minHeight = 180,
  hint,
}: {
  label?: string
  value: string
  onChange?: (value: string) => void
  language?: string
  error?: string
  required?: boolean
  readOnly?: boolean
  minHeight?: number
  hint?: string
}) {
  const { colors } = useTheme()
  const [focused, setFocused] = useState(false)
  const [copied, setCopied] = useState(false)
  const lines = value ? value.split("\n").length : 0

  const copy = async () => {
    tap()
    await Clipboard.setStringAsync(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <View style={{ gap: 6 }}>
      {label || language ? (
        <Row style={{ justifyContent: "space-between" }}>
          {label ? <FieldLabel label={label} required={required} /> : <View />}
          <Row gap={spacing.md}>
            {language ? <Muted style={{ fontSize: 12 }}>{language.toUpperCase()}</Muted> : null}
            <Muted style={{ fontSize: 12 }}>
              {lines} {lines === 1 ? "linha" : "linhas"}
            </Muted>
            <Pressable onPress={copy} hitSlop={8} accessibilityRole="button" accessibilityLabel="Copiar código">
              <Ionicons name={copied ? "checkmark" : "copy-outline"} size={16} color={colors.primary} />
            </Pressable>
          </Row>
        </Row>
      ) : null}
      <ScrollView
        horizontal
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        style={{
          borderWidth: focused || error ? 1.5 : 1,
          borderColor: error ? colors.error : focused ? colors.primary : colors.border,
          borderRadius: radius.md,
          backgroundColor: colors.input,
        }}
        contentContainerStyle={{ minWidth: "100%" }}
      >
        <TextInput
          value={value}
          onChangeText={onChange}
          editable={!readOnly}
          multiline
          scrollEnabled={false}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          smartInsertDelete={false}
          textAlignVertical="top"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          selectionColor={colors.primary}
          accessibilityLabel={label ?? "Código"}
          style={[
            font.small,
            {
              fontFamily: MONO,
              color: colors.text,
              minHeight,
              minWidth: "100%",
              padding: spacing.md,
              lineHeight: 18,
            },
          ]}
        />
      </ScrollView>
      {error ? <FieldMessage text={error} error /> : hint ? <FieldMessage text={hint} /> : null}
    </View>
  )
}
