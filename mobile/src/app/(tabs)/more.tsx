/** Mais: profile, every module of the web menu (same groups, subgroups and permissions), theme and sign-out. */
import { Ionicons } from "@expo/vector-icons"
import Constants from "expo-constants"
import { router } from "expo-router"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"

import { useMe } from "@/api/hooks"
import { useRpc } from "@/api/rpc"
import type { NavItem } from "@/api/types"
import { useSession } from "@/auth/session"
import { Avatar, Card, Muted, Screen, SectionTitle, SegmentedControl, Skeleton, tap, type IconName } from "@/components/ui"
import { ROLE_LABELS } from "@/lib/labels"
import { iconFor, routeForHref, TAB_HREFS } from "@/lib/nav"
import { font, spacing, useTheme, type ThemePreference } from "@/theme/theme"

export default function MoreScreen() {
  const { colors, preference, setPreference } = useTheme()
  const { user, signOut, serverUrl } = useSession()
  const me = useMe()
  const assistant = useRpc<{ enabled: boolean }>("assistant.enabled", [], { staleTime: 5 * 60_000 })
  // The web menu minus what the bottom tabs already open and the account items listed below.
  const groups = (me.data?.nav ?? [])
    .map((g) => ({ ...g, items: g.items.filter((i) => !TAB_HREFS.has(i.href) && i.href !== "/profile") }))
    .filter((g) => g.items.length > 0)
  if (!user) return null

  const confirmSignOut = () => {
    Alert.alert("Sair da conta", "Você precisará entrar novamente neste aparelho.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Sair", style: "destructive", onPress: () => void signOut() },
    ])
  }

  return (
    <Screen>
      <Card onPress={() => router.push("/profile")}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <Avatar name={user.name} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={[font.heading, { color: colors.text }]} numberOfLines={1}>
              {user.name}
            </Text>
            <Muted numberOfLines={1}>{user.email}</Muted>
            <Muted style={{ color: colors.primary, fontWeight: "600", marginTop: 2 }}>
              {ROLE_LABELS[user.role] ?? user.role}
            </Muted>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
        </View>
      </Card>

      {me.isPending ? (
        <Skeleton height={180} />
      ) : (
        groups.map((group) => (
          <View key={group.label} style={{ gap: spacing.sm }}>
            <SectionTitle>{group.label}</SectionTitle>
            <Card style={{ padding: 0, gap: 0 }}>
              {group.items.map((item, index) => (
                <ModuleRow
                  key={item.href}
                  item={item}
                  first={index === 0}
                  heading={item.subgroup && item.subgroup !== group.items[index - 1]?.subgroup ? item.subgroup : null}
                />
              ))}
            </Card>
          </View>
        ))
      )}

      {assistant.data?.enabled ? (
        <Card style={{ padding: 0, gap: 0 }}>
          <MenuRow icon="sparkles-outline" label="Assistente IA" onPress={() => router.push("/assistant")} first />
        </Card>
      ) : null}

      <SectionTitle>Conta</SectionTitle>
      <Card style={{ padding: 0, gap: 0 }}>
        <MenuRow icon="person-outline" label="Meu perfil" onPress={() => router.push("/profile")} first />
        <MenuRow icon="key-outline" label="Alterar senha" onPress={() => router.push("/change-password")} />
        <MenuRow icon="log-out-outline" label="Sair" onPress={confirmSignOut} danger />
      </Card>

      <SectionTitle>Aparência</SectionTitle>
      <SegmentedControl<ThemePreference>
        value={preference}
        onChange={setPreference}
        options={[
          { value: "system", label: "Sistema" },
          { value: "light", label: "Claro" },
          { value: "dark", label: "Escuro" },
        ]}
      />

      <View style={{ alignItems: "center", gap: 4, marginTop: spacing.lg }}>
        <Muted style={{ fontSize: 12 }}>Integração TOTVS · versão {Constants.expoConfig?.version ?? "1.0.0"}</Muted>
        <Muted style={{ fontSize: 12 }} numberOfLines={1}>
          {serverUrl.replace(/^https?:\/\//, "")}
        </Muted>
      </View>
    </Screen>
  )
}

/** A web page of the menu: opens its screen; pages still being brought to the app show as disabled. */
function ModuleRow({ item, first, heading }: { item: NavItem; first: boolean; heading: string | null }) {
  const { colors } = useTheme()
  const route = routeForHref(item.href)
  return (
    <>
      {heading ? (
        <Text
          style={[
            font.small,
            styles.subgroup,
            { color: colors.muted, borderTopColor: colors.border, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth },
          ]}
        >
          {heading.toUpperCase()}
        </Text>
      ) : null}
      <MenuRow
        icon={iconFor(item.icon)}
        label={item.label}
        description={route ? undefined : "Em breve no aplicativo"}
        onPress={() => route && router.push(route)}
        first={first && !heading}
        disabled={!route}
      />
    </>
  )
}

function MenuRow({
  icon,
  label,
  description,
  onPress,
  first,
  danger,
  disabled,
}: {
  icon: IconName
  label: string
  description?: string
  onPress: () => void
  first?: boolean
  danger?: boolean
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const tint = danger ? colors.error : colors.primary
  return (
    <Pressable
      onPress={() => {
        if (disabled) return
        tap()
        onPress()
      }}
      disabled={disabled}
      android_ripple={{ color: colors.primarySoft }}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
        pressed && { backgroundColor: colors.primarySoft },
        disabled && { opacity: 0.5 },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: danger ? colors.errorSoft : colors.primarySoft }]}>
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[font.body, { color: danger ? colors.error : colors.text, fontWeight: "500" }]}>{label}</Text>
        {description ? <Muted>{description}</Muted> : null}
      </View>
      {!danger && !disabled ? <Ionicons name="chevron-forward" size={18} color={colors.subtle} /> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 58,
    paddingVertical: spacing.sm,
  },
  subgroup: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: 4, fontWeight: "700", letterSpacing: 0.5 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
})
