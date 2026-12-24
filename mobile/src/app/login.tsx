/** Sign in: e-mail + password against the server (changeable; https://perschtech.vercel.app by default). */
import { Ionicons } from "@expo/vector-icons"
import Constants from "expo-constants"
import { useRef, useState } from "react"
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View, type TextInputInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ApiError, errorMessage, fieldError } from "@/api/client"
import { DEV_SERVER_URL, PRODUCTION_SERVER_URL, useSession } from "@/auth/session"
import { Banner, Button, Muted, TextField } from "@/components/ui"
import { normalizeServerUrl } from "@/lib/server-url"
import { font, radius, spacing, useTheme } from "@/theme/theme"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LoginScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { signIn, serverUrl, lastEmail, notice } = useSession()
  const [server, setServer] = useState(serverUrl)
  const [editingServer, setEditingServer] = useState(false)
  const [email, setEmail] = useState(lastEmail)
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<{ server?: string; email?: string; password?: string; form?: string }>({})
  const [loading, setLoading] = useState(false)
  const passwordRef = useRef<TextInputInstance>(null)
  // Set once the password is accepted and the account asks for a second step.
  const [twoFactor, setTwoFactor] = useState<"totp" | "email" | null>(null)
  const [code, setCode] = useState("")

  const submit = async (codeByEmail = twoFactor === "email") => {
    if (loading) return
    const next: typeof errors = {}
    const url = normalizeServerUrl(server)
    if (!url.ok) next.server = url.error
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail) next.email = "Informe seu e-mail"
    else if (!EMAIL.test(cleanEmail)) next.email = "E-mail inválido"
    if (!password) next.password = "Informe sua senha"
    setErrors(next)
    if (Object.keys(next).length || !url.ok) {
      if (next.server) setEditingServer(true)
      return
    }
    setLoading(true)
    try {
      const sameStep = !!twoFactor && codeByEmail === (twoFactor === "email")
      await signIn(url.url, cleanEmail, password, {
        ...(sameStep && code ? { code } : {}),
        ...(codeByEmail ? { codeByEmail: true } : {}),
      })
    } catch (error) {
      if (error instanceof ApiError && error.code.startsWith("TWO_FACTOR_")) {
        const method = error.extra.method === "email" ? "email" : "totp"
        setTwoFactor(method)
        setCode("")
        setErrors(error.code === "TWO_FACTOR_REQUIRED" ? {} : { form: error.message })
        return
      }
      setPassword("")
      setTwoFactor(null)
      if (error instanceof ApiError && error.status === 422) {
        setErrors({
          email: fieldError(error, "email"),
          password: fieldError(error, "password"),
          form: fieldError(error, "email") || fieldError(error, "password") ? undefined : error.message,
        })
      } else if (
        error instanceof ApiError &&
        (error.code === "BAD_RESPONSE" || error.code === "NETWORK" || error.code === "TIMEOUT")
      ) {
        setErrors({ form: error.message })
        if (error.code === "BAD_RESPONSE") setEditingServer(true)
      } else {
        setErrors({ form: errorMessage(error) })
      }
    } finally {
      setLoading(false)
    }
  }

  const host = server.replace(/^https?:\/\//, "")

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: spacing.xl,
          paddingTop: insets.top + spacing.xl,
          paddingBottom: insets.bottom + spacing.xl,
          gap: spacing.lg,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: "center", gap: spacing.md, marginBottom: spacing.md }}>
          <View
            style={{
              width: 76,
              height: 76,
              borderRadius: 22,
              backgroundColor: colors.primary,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="git-network-outline" size={38} color={colors.onPrimary} />
          </View>
          <Text style={[font.title, { color: colors.text, textAlign: "center" }]}>Integração TOTVS</Text>
          <Muted style={{ textAlign: "center", fontSize: 14 }}>Entre com a mesma conta do sistema web.</Muted>
        </View>

        {notice ? <Banner tone="warning" message={notice} /> : null}
        {errors.form ? <Banner tone="error" message={errors.form} /> : null}

        <TextField
          label="E-mail"
          icon="mail-outline"
          value={email}
          onChangeText={(text) => {
            setEmail(text)
            if (errors.email) setErrors((e) => ({ ...e, email: undefined }))
          }}
          placeholder="voce@empresa.com.br"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          error={errors.email}
          editable={!loading}
        />
        <TextField
          ref={passwordRef}
          label="Senha"
          icon="lock-closed-outline"
          value={password}
          onChangeText={(text) => {
            setPassword(text)
            if (errors.password) setErrors((e) => ({ ...e, password: undefined }))
          }}
          placeholder="Sua senha"
          secureToggle
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => submit()}
          error={errors.password}
          editable={!loading}
        />

        {twoFactor ? (
          <>
            <TextField
              label="Código de verificação"
              icon="keypad-outline"
              value={code}
              onChangeText={(text) => setCode(text.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              hint={twoFactor === "totp" ? "Digite o código do aplicativo autenticador." : "Digite o código enviado para o seu e-mail."}
              autoFocus
              editable={!loading}
            />
            {twoFactor === "totp" ? (
              <Button title="Receber código por e-mail" variant="ghost" compact onPress={() => submit(true)} />
            ) : null}
          </>
        ) : null}

        <Button
          title={twoFactor ? "Confirmar" : "Entrar"}
          icon="log-in-outline"
          onPress={() => submit()}
          loading={loading}
          disabled={!!twoFactor && code.length !== 6}
        />

        {editingServer ? (
          <View style={{ gap: spacing.sm }}>
            <TextField
              label="Endereço do servidor"
              icon="server-outline"
              value={server}
              onChangeText={(text) => {
                setServer(text)
                if (errors.server) setErrors((e) => ({ ...e, server: undefined }))
              }}
              placeholder={PRODUCTION_SERVER_URL}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              error={errors.server}
              hint={
                DEV_SERVER_URL
                  ? "No celular, use o IP do Mac (não “localhost”). O sistema precisa estar rodando com npm run dev."
                  : "O mesmo endereço que você usa no navegador."
              }
              editable={!loading}
            />
            {DEV_SERVER_URL && server !== DEV_SERVER_URL ? (
              <Button
                title={`Usar o sistema deste Mac (${DEV_SERVER_URL.replace("http://", "")})`}
                variant="ghost"
                compact
                onPress={() => setServer(DEV_SERVER_URL!)}
              />
            ) : null}
            {server !== PRODUCTION_SERVER_URL ? (
              <Button
                title="Usar o servidor oficial"
                variant="ghost"
                compact
                onPress={() => setServer(PRODUCTION_SERVER_URL)}
              />
            ) : null}
          </View>
        ) : (
          <Pressable
            onPress={() => setEditingServer(true)}
            accessibilityRole="button"
            accessibilityLabel="Alterar servidor"
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: spacing.sm,
              borderRadius: radius.md,
            }}
          >
            <Ionicons name="server-outline" size={14} color={colors.muted} />
            <Muted numberOfLines={1}>{host}</Muted>
            <Text style={[font.small, { color: colors.primary, fontWeight: "600" }]}>Alterar</Text>
          </Pressable>
        )}

        {/* The reset runs on the web page of the server chosen above. */}
        <Pressable
          onPress={() => {
            const url = normalizeServerUrl(server)
            if (url.ok) void Linking.openURL(`${url.url}/forgot-password`)
            else setEditingServer(true)
          }}
          accessibilityRole="link"
          style={{ alignItems: "center", padding: spacing.sm, marginTop: spacing.sm }}
        >
          <Text style={[font.small, { color: colors.primary, fontWeight: "600" }]}>Esqueci minha senha</Text>
        </Pressable>
        <Muted style={{ textAlign: "center", fontSize: 11 }}>Versão {Constants.expoConfig?.version ?? "1.0.0"}</Muted>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
