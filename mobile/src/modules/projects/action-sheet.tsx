/** A bottom sheet of actions: what the web puts in a row's "⋯" or right-click menu. */
import { Ionicons } from "@expo/vector-icons"
import { Pressable, Text } from "react-native"

import { SheetModal } from "@/components/sheet-modal"
import { ColorDot, Row, tap, type IconName } from "@/components/ui"
import { font, spacing, useTheme } from "@/theme/theme"

export type Action = {
  label: string
  icon?: IconName
  color?: string
  destructive?: boolean
  selected?: boolean
  /** Changes the sheet's own content (a submenu) instead of closing it. */
  keepOpen?: boolean
  onPress: () => void
}

/** Alerts, navigation and other modals wait for this sheet to leave the screen (iOS drops them). */
const CLOSE_MS = 350

export function ActionSheet({
  visible,
  title,
  actions,
  onClose,
}: {
  visible: boolean
  title: string
  actions: Action[]
  onClose: () => void
}) {
  const { colors } = useTheme()
  return (
    <SheetModal visible={visible} title={title} onClose={onClose}>
      {actions.map((action) => (
        <Pressable
          key={action.label}
          onPress={() => {
            tap()
            if (action.keepOpen) return action.onPress()
            onClose()
            setTimeout(action.onPress, CLOSE_MS)
          }}
          style={({ pressed }) => ({ paddingVertical: spacing.md, opacity: pressed ? 0.6 : 1 })}
          accessibilityRole="button"
          accessibilityState={{ selected: action.selected }}
        >
          <Row gap={spacing.md}>
            {action.color ? <ColorDot color={action.color} size={12} /> : null}
            {action.icon ? (
              <Ionicons name={action.icon} size={20} color={action.destructive ? colors.error : colors.muted} />
            ) : null}
            <Text style={[font.body, { flex: 1, color: action.destructive ? colors.error : colors.text }]}>{action.label}</Text>
            {action.selected ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
          </Row>
        </Pressable>
      ))}
    </SheetModal>
  )
}
