/** Mais: profile, the other modules, theme and sign-out. */
import { Ionicons } from "@expo/vector-icons"
import Constants from "expo-constants"
import { router, type Href } from "expo-router"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"

import { useSession } from "@/auth/session"
import { Avatar, Card, Muted, Screen, SectionTitle, SegmentedControl, tap, type IconName } from "@/components/ui"
import { ROLE_LABELS } from "@/lib/labels"
import { font, spacing, useTheme, type ThemePreference } from "@/theme/theme"

export default function MoreScreen() {
  const { colors, preference, setPreference } = useTheme()
  const { user, can, signOut, serverUrl } = useSession()
  if (!user) return null

  const modules: { icon: IconName; label: string; description: string; href: Href; show: boolean }[] = [
    {
      icon: "briefcase-outline",
      label: "Projetos",
      description: "Andamento, saúde e equipe",
      href: "/projects",
      show: can("projects", "read"),
    },
    {
      icon: "wallet-outline",
      label: "Despesas",
      description: "Lançamentos por mês",
      href: "/expenses",
      show: can("expenses", "read"),
    },
  ]
  const visibleModules = modules.filter((m) => m.show)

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

      {visibleModules.length > 0 ? (
        <>
          <SectionTitle>Módulos</SectionTitle>
          <Card style={{ padding: 0, gap: 0 }}>
            {visibleModules.map((m, index) => (
              <MenuRow
                key={m.label}
                icon={m.icon}
                label={m.label}
                description={m.description}
                onPress={() => router.push(m.href)}
                first={index === 0}
              />
            ))}
          </Card>
        </>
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
        <Muted style={{ fontSize: 12, textAlign: "center" }}>
          Configurações administrativas, TBC, SOAP e Rubeus ficam no sistema web.
        </Muted>
      </View>
    </Screen>
  )
}

function MenuRow({
  icon,
  label,
  description,
  onPress,
  first,
  danger,
}: {
  icon: IconName
  label: string
  description?: string
  onPress: () => void
  first?: boolean
  danger?: boolean
}) {
  const { colors } = useTheme()
  const tint = danger ? colors.error : colors.primary
  return (
    <Pressable
      onPress={() => {
        tap()
        onPress()
      }}
      android_ripple={{ color: colors.primarySoft }}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
        pressed && { backgroundColor: colors.primarySoft },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: danger ? colors.errorSoft : colors.primarySoft }]}>
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[font.body, { color: danger ? colors.error : colors.text, fontWeight: "500" }]}>{label}</Text>
        {description ? <Muted>{description}</Muted> : null}
      </View>
      {!danger ? <Ionicons name="chevron-forward" size={18} color={colors.subtle} /> : null}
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
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
})
