/** New password + confirmation with the live rule checklist (reset and change password screens). */
import { Ionicons } from "@expo/vector-icons"
import { useRef, useState } from "react"
import { Text, View, type TextInputInstance } from "react-native"

import { ApiError, api, errorMessage, fieldError } from "@/api/client"
import type { AuthResponse } from "@/api/types"
import { useSession } from "@/auth/session"
import { PASSWORD_RULES, passwordIsValid } from "@/lib/password"
import { font, spacing, useTheme } from "@/theme/theme"
import { Banner, Button, Card, TextField } from "./ui"
import { useToast } from "./toast"

export function PasswordForm({ mode, onDone }: { mode: "reset" | "change"; onDone?: () => void }) {
  const { colors } = useTheme()
  const { applyAuth } = useSession()
  const toast = useToast()
  const [current, setCurrent] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errors, setErrors] = useState<{ current?: string; password?: string; confirm?: string; form?: string }>({})
  const [loading, setLoading] = useState(false)
  const newRef = useRef<TextInputInstance>(null)
  const confirmRef = useRef<TextInputInstance>(null)

  const submit = async () => {
    if (loading) return
    const next: typeof errors = {}
    if (mode === "change" && !current) next.current = "Informe a senha atual"
    if (!passwordIsValid(password)) next.password = "A nova senha não atende aos requisitos abaixo"
    if (password !== confirm) next.confirm = "As senhas não conferem"
    setErrors(next)
    if (Object.keys(next).length) return

    setLoading(true)
    try {
      const auth =
        mode === "change"
          ? await api<AuthResponse>("/auth/change-password", {
              method: "POST",
              body: { currentPassword: current, newPassword: password },
            })
          : await api<AuthResponse>("/auth/reset-password", {
              method: "POST",
              body: { newPassword: password, confirmPassword: confirm },
            })
      setCurrent("")
      setPassword("")
      setConfirm("")
      await applyAuth(auth)
      toast("Senha alterada com sucesso")
      onDone?.()
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setErrors({
          current: fieldError(error, "currentPassword"),
          password: fieldError(error, "newPassword"),
          confirm: fieldError(error, "confirmPassword"),
          form: error.fieldErrors && Object.keys(error.fieldErrors).length ? undefined : error.message,
        })
      } else {
        setErrors({ form: errorMessage(error) })
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <View style={{ gap: spacing.lg }}>
      {errors.form ? <Banner tone="error" message={errors.form} /> : null}
      {mode === "change" ? (
        <TextField
          label="Senha atual"
          value={current}
          onChangeText={setCurrent}
          secureToggle
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="next"
          onSubmitEditing={() => newRef.current?.focus()}
          error={errors.current}
          required
        />
      ) : null}
      <TextField
        ref={newRef}
        label="Nova senha"
        value={password}
        onChangeText={setPassword}
        secureToggle
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        error={errors.password}
        required
      />
      <TextField
        ref={confirmRef}
        label="Confirmar nova senha"
        value={confirm}
        onChangeText={setConfirm}
        secureToggle
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={submit}
        error={errors.confirm}
        required
      />
      <Card style={{ gap: 6 }}>
        <Text style={[font.small, { color: colors.muted, fontWeight: "600" }]}>A senha precisa ter:</Text>
        {PASSWORD_RULES.map((rule) => {
          const ok = rule.test(password)
          return (
            <View key={rule.label} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons
                name={ok ? "checkmark-circle" : "ellipse-outline"}
                size={16}
                color={ok ? colors.success : colors.subtle}
              />
              <Text style={[font.small, { color: ok ? colors.text : colors.muted }]}>{rule.label}</Text>
            </View>
          )
        })}
        {confirm.length > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons
              name={confirm === password ? "checkmark-circle" : "close-circle"}
              size={16}
              color={confirm === password ? colors.success : colors.error}
            />
            <Text style={[font.small, { color: colors.text }]}>
              {confirm === password ? "As senhas conferem" : "As senhas não conferem"}
            </Text>
          </View>
        ) : null}
      </Card>
      <Button
        title={mode === "change" ? "Alterar senha" : "Salvar nova senha"}
        icon="shield-checkmark-outline"
        onPress={submit}
        loading={loading}
      />
    </View>
  )
}
