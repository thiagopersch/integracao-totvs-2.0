/** Meu perfil: the web's Perfil page — data, password, color, notifications and Google Agenda. */
import { router } from "expo-router"
import { useState } from "react"
import { Alert, View } from "react-native"

import { ApiError, errorMessage, fieldError } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import {
  Avatar,
  Button,
  Card,
  ErrorState,
  InfoRow,
  Muted,
  Screen,
  SectionTitle,
  SegmentedControl,
  SkeletonList,
  SwitchRow,
  TextField,
} from "@/components/ui"
import { ROLE_LABELS } from "@/lib/labels"
import { openWebPage } from "@/lib/web-flow"
import { THEME_COLORS, accentFor } from "@/theme/accent"
import { spacing, useTheme, type ThemePreference } from "@/theme/theme"

type Profile = { name: string; email: string; image: string | null; emailNotifications: boolean }
type GoogleStatus = { connected: boolean; needsReauth: boolean; configured: boolean; email?: string | null }

export default function ProfileScreen() {
  const query = useRpc<Profile>("account.profile")
  if (query.isError && !query.data) {
    return (
      <Screen>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Screen>
    )
  }
  if (!query.data) {
    return (
      <Screen>
        <SkeletonList count={4} height={90} />
      </Screen>
    )
  }
  return <ProfileForm profile={query.data} />
}

function ProfileForm({ profile }: { profile: Profile }) {
  const { user, updateUser, can } = useSession()
  const { preference, setPreference, dark } = useTheme()
  const toast = useToast()
  const [name, setName] = useState(profile.name)
  const [image, setImage] = useState(profile.image ?? "")
  const [errors, setErrors] = useState<{ name?: string; image?: string }>({})

  const save = useRpcMutation<{ data?: { name: string; image: string | null } }>("account.update")
  const color = useRpcMutation("account.themeColor")
  const notifications = useRpcMutation("account.emailNotifications")

  if (!user) return null
  const changed = name.trim() !== profile.name || image.trim() !== (profile.image ?? "")

  const submit = () => {
    if (name.trim().length < 3) return setErrors({ name: "Nome deve ter no mínimo 3 caracteres" })
    setErrors({})
    save.mutate([{ name: name.trim(), image: image.trim() }], {
      onSuccess: () => {
        updateUser({ ...user, name: name.trim(), image: image.trim() || null })
        toast("Perfil atualizado")
      },
      onError: (e) =>
        setErrors({
          name: e instanceof ApiError ? (fieldError(e, "name") ?? errorMessage(e)) : errorMessage(e),
          image: e instanceof ApiError ? fieldError(e, "image") : undefined,
        }),
    })
  }

  // Optimistic, like the web: the color changes at once and goes back if the server refuses.
  const chooseColor = (key: string) => {
    const previous = user.themeColor
    updateUser({ ...user, themeColor: key === "default" ? null : key })
    color.mutate([key], {
      onError: (e) => {
        updateUser({ ...user, themeColor: previous })
        toast(errorMessage(e), "error")
      },
    })
  }

  const emailOn = notifications.isPending ? (notifications.variables?.[0] as boolean) : profile.emailNotifications

  return (
    <Screen keyboard>
      <View style={{ alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md }}>
        <Avatar name={user.name} size={72} />
        <Muted>{ROLE_LABELS[user.role] ?? user.role}</Muted>
      </View>

      <Card style={{ gap: spacing.lg }}>
        <TextField label="Nome" value={name} onChangeText={setName} error={errors.name} autoCapitalize="words" maxLength={120} />
        <TextField
          label="URL do avatar"
          value={image}
          onChangeText={setImage}
          error={errors.image}
          placeholder="https://... (opcional)"
          autoCapitalize="none"
          keyboardType="url"
        />
        <Button title="Salvar" icon="checkmark" onPress={submit} loading={save.isPending} disabled={!changed} />
      </Card>

      <Card>
        <InfoRow icon="mail-outline" label="E-mail">
          {profile.email}
        </InfoRow>
        <InfoRow icon="shield-checkmark-outline" label="Perfil de acesso">
          {ROLE_LABELS[user.role] ?? user.role}
        </InfoRow>
      </Card>

      <Button title="Alterar senha" icon="key-outline" variant="secondary" onPress={() => router.push("/change-password")} />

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
      <PickerField
        label="Cor do tema"
        options={THEME_COLORS.map((c) => ({
          id: c.key,
          name: c.label,
          color: accentFor(c.key, dark)?.primary ?? (dark ? "#66d18f" : "#008236"),
        }))}
        value={[user.themeColor ?? "default"]}
        onChange={(v) => v[0] && chooseColor(v[0])}
      />

      <SectionTitle>Notificações</SectionTitle>
      <Card>
        <Muted>No aplicativo: sempre ativo</Muted>
        <SwitchRow
          label="E-mail"
          value={emailOn}
          onChange={(v) => notifications.mutate([v], { onError: (e) => toast(errorMessage(e), "error") })}
        />
      </Card>

      {can("agenda", "read") ? <GoogleAgendaCard /> : null}
    </Screen>
  )
}

/** components/agenda/google-connection-card.tsx: connecting happens on the web page (Google OAuth). */
function GoogleAgendaCard() {
  const toast = useToast()
  const status = useRpc<GoogleStatus>("agenda.status", [], { retry: false })
  const disconnect = useRpcMutation("account.disconnectGoogle", { invalidate: ["agenda"] })
  const data = status.data
  if (!data) return null
  const linked = data.connected || data.needsReauth

  const confirm = () =>
    Alert.alert(
      "Desconectar Google Agenda",
      "O acesso é revogado no Google e a Agenda para de mostrar os seus eventos. Os eventos continuam na sua conta.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Desconectar",
          style: "destructive",
          onPress: () =>
            disconnect.mutate([], {
              onSuccess: () => toast("Agenda do Google desconectada"),
              onError: (e) => toast(errorMessage(e), "error"),
            }),
        },
      ]
    )

  return (
    <>
      <SectionTitle>Google Agenda</SectionTitle>
      <Card style={{ gap: spacing.md }}>
        <Muted>
          {data.connected
            ? `Conectada como ${data.email}`
            : data.needsReauth
              ? `O acesso de ${data.email} expirou: reconecte`
              : data.configured
                ? "Conecte a sua conta para ver e criar eventos na Agenda"
                : "A integração ainda não foi configurada pelo administrador"}
        </Muted>
        {data.configured && !data.connected ? (
          <Button
            title={data.needsReauth ? "Reconectar" : "Conectar"}
            icon="logo-google"
            onPress={() =>
              openWebPage("/operations/agenda")
                .then(() => status.refetch())
                .catch((e) => toast(errorMessage(e), "error"))
            }
          />
        ) : null}
        {linked ? (
          <Button title="Desconectar" variant="secondary" loading={disconnect.isPending} onPress={confirm} />
        ) : null}
      </Card>
    </>
  )
}
