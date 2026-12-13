/**
 * Full-screen sheet with a Cancelar / title / Limpar header, scrolling content and an "Aplicar"
 * footer — the look of the demands filter, reused by every filter and small dialog of the modules.
 */
import { type ReactNode } from "react"
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { font, spacing, useTheme } from "@/theme/theme"

import { Button, tap } from "./ui"

export function SheetModal({
  visible,
  title,
  onClose,
  onClear,
  onApply,
  applyLabel = "Aplicar filtros",
  applyLoading,
  applyDisabled,
  children,
}: {
  visible: boolean
  title: string
  onClose: () => void
  onClear?: () => void
  onApply?: () => void
  applyLabel?: string
  applyLoading?: boolean
  applyDisabled?: boolean
  children: ReactNode
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : undefined}
      onRequestClose={onClose}
      statusBarTranslucent={Platform.OS === "android"}
    >
      <View
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === "android" ? insets.top : 0 }}
      >
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" style={{ width: 80 }}>
            <Text style={[font.body, { color: colors.primary }]}>Cancelar</Text>
          </Pressable>
          <Text style={[font.heading, { color: colors.text, flex: 1, textAlign: "center" }]} numberOfLines={1}>
            {title}
          </Text>
          <View style={{ width: 80, alignItems: "flex-end" }}>
            {onClear ? (
              <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button">
                <Text style={[font.body, { color: colors.primary }]}>Limpar</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 140 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {children}
        </ScrollView>
        {onApply ? (
          <View
            style={[
              styles.footer,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.border,
                paddingBottom: insets.bottom + spacing.md,
              },
            ]}
          >
            <Button
              title={applyLabel}
              icon="checkmark"
              loading={applyLoading}
              disabled={applyDisabled}
              onPress={() => {
                tap()
                onApply()
              }}
            />
          </View>
        ) : null}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
