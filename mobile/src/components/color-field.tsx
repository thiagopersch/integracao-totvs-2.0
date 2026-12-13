/** Color input of the registry forms (the web's <input type="color">): swatches + hex + random. */
import { Ionicons } from "@expo/vector-icons"
import { Pressable, View } from "react-native"

import { isHexColor, randomColor, SWATCHES } from "@/lib/colors"
import { spacing, useTheme } from "@/theme/theme"

import { FieldLabel, FieldMessage, Row, TextField, tap } from "./ui"

export function ColorField({
  label,
  value,
  onChange,
  error,
  required,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  required?: boolean
}) {
  const { colors } = useTheme()
  const valid = isHexColor(value)
  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} required={required} />
      <Row gap={spacing.sm} style={{ alignItems: "center" }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 10,
            backgroundColor: valid ? value : colors.input,
            borderWidth: 1,
            borderColor: colors.border,
          }}
          accessibilityLabel={`Cor atual ${value}`}
        />
        <View style={{ flex: 1 }}>
          <TextField
            value={value}
            onChangeText={(text) => onChange(text.startsWith("#") ? text : `#${text}`)}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={7}
            placeholder="#8b5cf6"
            accessibilityLabel={`${label} em hexadecimal`}
          />
        </View>
        <Pressable
          onPress={() => {
            tap()
            onChange(randomColor())
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Cor aleatória"
          style={{ padding: 8 }}
        >
          <Ionicons name="shuffle" size={22} color={colors.primary} />
        </Pressable>
      </Row>
      <Row wrap gap={10}>
        {SWATCHES.map((swatch) => {
          const selected = swatch.toLowerCase() === value.toLowerCase()
          return (
            <Pressable
              key={swatch}
              onPress={() => {
                tap()
                onChange(swatch)
              }}
              accessibilityRole="button"
              accessibilityLabel={`Cor ${swatch}`}
              accessibilityState={{ selected }}
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: swatch,
                borderWidth: selected ? 3 : 0,
                borderColor: colors.text,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {selected ? <Ionicons name="checkmark" size={16} color="#ffffff" /> : null}
            </Pressable>
          )
        })}
      </Row>
      {error ? (
        <FieldMessage text={error} error />
      ) : !valid ? (
        <FieldMessage text="Use o formato #RRGGBB." error />
      ) : null}
    </View>
  )
}
