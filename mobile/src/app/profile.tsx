/** Meu perfil: name (PATCH /me), read-only e-mail and role, theme and password shortcuts. */
import { useMutation } from "@tanstack/react-query"
import { router } from "expo-router"
import { useState } from "react"
import { View } from "react-native"

import { ApiError, api, errorMessage, fieldError } from "@/api/client"
import type { SessionUser } from "@/api/types"
import { useSession } from "@/auth/session"
import { useToast } from "@/components/toast"
import {
  Avatar,
  Button,
  Card,
  InfoRow,
  Muted,
  Screen,
  SectionTitle,
  SegmentedControl,
  TextField,
} from "@/components/ui"
import { ROLE_LABELS } from "@/lib/labels"
import { spacing, useTheme, type ThemePreference } from "@/theme/theme"

export default function ProfileScreen() {
  const { user, updateUser } = useSession()
  const { preference, setPreference } = useTheme()
  const toast = useToast()
  const [name, setName] = useState(user?.name ?? "")
  const [error, setError] = useState<string | undefined>()

  const save = useMutation({
    mutationFn: (value: string) => api<{ user: SessionUser }>("/me", { method: "PATCH", body: { name: value } }),
    onSuccess: ({ user: next }) => {
      updateUser(next)
      setName(next.name)
      toast("Perfil atualizado")
    },
    onError: (e) => setError(e instanceof ApiError ? (fieldError(e, "name") ?? errorMessage(e)) : errorMessage(e)),
  })

  if (!user) return null
  const trimmed = name.trim()
  const changed = trimmed !== user.name

  const submit = () => {
    if (trimmed.length < 2) return setError("Nome deve ter no mínimo 2 caracteres")
    setError(undefined)
    save.mutate(trimmed)
  }

  return (
    <Screen keyboard>
      <View style={{ alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md }}>
        <Avatar name={user.name} size={72} />
        <Muted>{ROLE_LABELS[user.role] ?? user.role}</Muted>
      </View>

      <Card style={{ gap: spacing.lg }}>
        <TextField
          label="Nome"
          value={name}
          onChangeText={(v) => {
            setName(v)
            if (error) setError(undefined)
          }}
          error={error}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={() => changed && submit()}
          maxLength={120}
        />
        <Button title="Salvar nome" icon="checkmark" onPress={submit} loading={save.isPending} disabled={!changed} />
      </Card>

      <Card>
        <InfoRow icon="mail-outline" label="E-mail">
          {user.email}
        </InfoRow>
        <InfoRow icon="shield-checkmark-outline" label="Perfil de acesso">
          {ROLE_LABELS[user.role] ?? user.role}
        </InfoRow>
        <Muted style={{ fontSize: 12 }}>
          E-mail e perfil de acesso são alterados por um administrador no sistema web.
        </Muted>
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

      <Button
        title="Alterar senha"
        icon="key-outline"
        variant="secondary"
        onPress={() => router.push("/change-password")}
      />
    </Screen>
  )
}
