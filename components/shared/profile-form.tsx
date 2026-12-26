"use client"

import { signOut, useSession } from "next-auth/react"
import { useOptimistic, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/ui/button"
import { ActionBar } from "@/components/shared/action-bar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { PasswordInput } from "@/components/ui/password-input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { ImageUploadPreview } from "@/components/shared/image-upload-preview"
import { useImageField } from "@/hooks/use-image-field"
import { HomePageSelect } from "@/components/shared/home-page-select"
import { Loader2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { updateProfileAction } from "@/actions/auth/profile"
import { changePasswordAction } from "@/actions/auth/login"
import { updateNotificationSetting } from "@/actions/notifications"
import { EmailPreferences } from "@/components/shared/email-preferences"
import { changePasswordSchema } from "@/schemas/auth.schema"
import { z } from "zod"
import type { AuthUser } from "@/types/auth"
import { ThemeColorPicker } from "@/components/shared/theme-color-picker"

const profileSchema = z.object({
  name: z.string().min(3, "Nome deve ter no mínimo 3 caracteres"),
  image: z.string().optional(),
})

export function ProfileDataCard({ user, permissions }: { user: AuthUser; /** To list only the pages this user can open as home page. */ permissions: string[] }) {
  const router = useRouter()
  const { update } = useSession()
  const [profileLoading, setProfileLoading] = useState(false)

  const photo = useImageField(user.image, 512)

  const profileForm = useForm<z.infer<typeof profileSchema>>({
    mode: "onChange",
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user.name, image: user.image ?? "" },
  })

  async function onProfileSubmit(data: z.infer<typeof profileSchema>) {
    setProfileLoading(true)
    const formData = new FormData()
    formData.append("name", data.name)
    if (photo.file) formData.append("file", photo.file)
    else formData.append("image", photo.removed ? "" : (user.image ?? ""))

    try {
      const result = await updateProfileAction(formData)
      if (result.success) {
        toast.success("Perfil atualizado")
        // Re-reads name and photo into the session cookie, so the header shows them.
        await update()
        router.refresh()
      } else {
        toast.error(result.error || "Erro ao atualizar perfil")
      }
    } catch {
      // The request itself failed (file too large for the host, connection lost): no result to read.
      toast.error("Não foi possível enviar. Verifique a conexão ou use uma imagem menor.")
    } finally {
      setProfileLoading(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dados do perfil</CardTitle>
        <CardDescription>Atualize seu nome e avatar</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={profileForm.handleSubmit(onProfileSubmit)} className="space-y-4">
          <ImageUploadPreview
            label="Foto"
            preview={photo.preview}
            previewClassName="h-24 w-24 rounded-full"
            accept="image/png,image/jpeg,image/webp"
            formatHint="PNG, JPG ou WebP, até 2 MB"
            dimensionHint="Imagem quadrada fica melhor"
            onSelect={photo.select}
            onRemove={photo.remove}
            changeLabel="Trocar foto"
            unoptimized
          />
          <Field>
            <FieldLabel htmlFor="name">Nome</FieldLabel>
            <Input id="name" {...profileForm.register("name")} aria-invalid={!!profileForm.formState.errors.name} />
            <FieldError errors={[profileForm.formState.errors.name]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="profileEmail">E-mail</FieldLabel>
            <Input id="profileEmail" value={user.email} disabled />
          </Field>
          <HomePageSelect permissions={permissions} />
          <ActionBar>
            <Button type="submit" disabled={profileLoading}>
              {profileLoading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Salvar
            </Button>
          </ActionBar>
        </form>
      </CardContent>
    </Card>
  )
}

export function PasswordCard() {
  const [passwordLoading, setPasswordLoading] = useState(false)

  const passwordForm = useForm<z.infer<typeof changePasswordSchema>>({
    mode: "onChange",
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  })

  async function onPasswordSubmit(data: z.infer<typeof changePasswordSchema>) {
    setPasswordLoading(true)
    const formData = new FormData()
    formData.append("currentPassword", data.currentPassword)
    formData.append("newPassword", data.newPassword)

    const result = await changePasswordAction(formData)
    if (result.success) {
      // Changing the password revokes every session opened before it, this one included.
      toast.success("Senha alterada com sucesso. Entre novamente com a nova senha.")
      passwordForm.reset()
      await signOut({ redirectTo: "/login" })
    } else {
      toast.error(result.error || "Erro ao alterar senha")
    }
    setPasswordLoading(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Alterar senha</CardTitle>
        <CardDescription>Sua senha deve ser forte e única</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} className="space-y-4">
          <Field>
            <FieldLabel htmlFor="currentPassword">Senha atual</FieldLabel>
            <Controller
              control={passwordForm.control}
              name="currentPassword"
              render={({ field }) => (
                <PasswordInput
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  aria-invalid={!!passwordForm.formState.errors.currentPassword}
                  placeholder="Senha atual"
                />
              )}
            />
            <FieldError errors={[passwordForm.formState.errors.currentPassword]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="newPassword">Nova senha</FieldLabel>
            <Controller
              control={passwordForm.control}
              name="newPassword"
              render={({ field }) => (
                <PasswordInput
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  aria-invalid={!!passwordForm.formState.errors.newPassword}
                  placeholder="Nova senha"
                  showStrength
                />
              )}
            />
            <FieldError errors={[passwordForm.formState.errors.newPassword]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="confirmPassword">Confirmar nova senha</FieldLabel>
            <Controller
              control={passwordForm.control}
              name="confirmPassword"
              render={({ field }) => (
                <PasswordInput
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  aria-invalid={!!passwordForm.formState.errors.confirmPassword}
                  placeholder="Confirme a nova senha"
                />
              )}
            />
            <FieldError errors={[passwordForm.formState.errors.confirmPassword]} />
          </Field>
          <ActionBar>
            <Button type="submit" disabled={passwordLoading}>
              {passwordLoading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Alterar senha
            </Button>
          </ActionBar>
        </form>
      </CardContent>
    </Card>
  )
}

export function AppearanceCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Aparência</CardTitle>
        <CardDescription>Escolha a cor principal do aplicativo — fica salva no seu perfil</CardDescription>
      </CardHeader>
      <CardContent>
        <ThemeColorPicker />
      </CardContent>
    </Card>
  )
}

export function NotificationsCard({ initialEmailNotifications }: { /** Read by the server page — no client fetch, no flicker of the switch. */ initialEmailNotifications: boolean }) {
  const [emailNotifications, setEmailNotifications] = useState(initialEmailNotifications)
  const [optimisticEmail, setOptimisticEmail] = useOptimistic(emailNotifications)
  const [, startTransition] = useTransition()

  // Optimistic: the switch flips immediately; reverted with a toast if the server refuses.
  function handleEmailNotificationsChange(checked: boolean) {
    startTransition(async () => {
      setOptimisticEmail(checked)
      const result = await updateNotificationSetting("EMAIL", checked)
      if (result.success) setEmailNotifications(checked)
      else toast.error(result.error || "Erro ao atualizar preferência de notificação")
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notificações</CardTitle>
        <CardDescription>Escolha por quais canais você quer ser avisado</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <Checkbox id="appNotifications" checked disabled />
          <Label htmlFor="appNotifications" className="text-muted-foreground">No aplicativo (sempre ativo)</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="emailNotifications"
            checked={optimisticEmail}
            onCheckedChange={(v) => handleEmailNotificationsChange(v === true)}
          />
          <Label htmlFor="emailNotifications">E-mail</Label>
        </div>
        {optimisticEmail && <EmailPreferences />}
      </CardContent>
    </Card>
  )
}
