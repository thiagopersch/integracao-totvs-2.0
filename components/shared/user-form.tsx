"use client"

import { useForm, useWatch, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { createUserSchema, updateUserSchema, type CreateUserInput } from "@/schemas/user.schema"
import { createUser, updateUser } from "@/actions/admin/users"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { DialogBody, DialogFooter } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/lib/toast"
import { Loader2 } from "lucide-react"
import { useState } from "react"
import type { Client, User } from "@/generated/prisma/client"
import { ClientAccessPicker } from "./client-access-picker"
import { BranchAccessPicker } from "./branch-access-picker"

interface UserFormProps {
  user?: Omit<User, "password"> & {
    allowedClients?: { id: string }[]
    allowedBranches?: { id: string }[]
    extraRoles?: { id: string }[]
  }
  /** Clients of the organization; omitted when the signed-in user can't release them (users:update). */
  clients?: Pick<Client, "id" | "name" | "color">[]
  /** Branches of those clients, to restrict the user to some of them; omitted together with `clients`. */
  branches?: { id: string; name: string; clientId: string }[]
  /** Custom roles to add on top of the profile; omitted when the signed-in user can't assign them
   *  (users:update). A role with `assignable: false` holds permissions the signed-in user lacks. */
  roles?: { id: string; name: string; description: string | null; assignable: boolean }[]
  onSuccess: () => void
  onCancel: () => void
}

export function UserForm({ user, clients, branches, roles, onSuccess, onCancel }: UserFormProps) {
  const [loading, setLoading] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, dirtyFields },
  } = useForm<CreateUserInput>({
    mode: "onChange",
    resolver: zodResolver(user ? updateUserSchema : createUserSchema) as unknown as Resolver<CreateUserInput>,
    defaultValues: user
      ? {
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          changePassword: user.changePassword,
          clientIds: user.allowedClients?.map((c) => c.id) ?? [],
          branchIds: user.allowedBranches?.map((b) => b.id) ?? [],
          extraRoleIds: user.extraRoles?.map((r) => r.id) ?? [],
        }
      : { status: true, role: "USER", changePassword: false, clientIds: [], branchIds: [], extraRoleIds: [] },
  })
  const selectedClientIds = useWatch({ control, name: "clientIds" }) ?? []

  async function onSubmit(data: CreateUserInput) {
    setLoading(true)
    const formData = new FormData()
    const { clientIds, branchIds, extraRoleIds, ...fields } = data
    // The user clears this flag themselves: on edit, send it only if the admin toggled it, so saving
    // a form opened before their reset doesn't force another one.
    if (user && !dirtyFields.changePassword) delete fields.changePassword
    Object.entries(fields).forEach(([key, value]) => {
      if (value !== undefined) formData.append(key, String(value))
    })
    if (clients) {
      // The marker tells "none selected" apart from "this form doesn't edit client access".
      formData.append("clientIdsProvided", "true")
      clientIds?.forEach((id) => formData.append("clientIds", id))
      // Only branches of the clients still selected are sent; the server drops any other anyway.
      const branchClientIds = new Set(clientIds ?? [])
      const branchesOfSelected = new Set(
        (branches ?? []).filter((b) => branchClientIds.has(b.clientId)).map((b) => b.id)
      )
      formData.append("branchIdsProvided", "true")
      branchIds?.filter((id) => branchesOfSelected.has(id)).forEach((id) => formData.append("branchIds", id))
    }
    if (roles) {
      formData.append("extraRoleIdsProvided", "true")
      extraRoleIds?.forEach((id) => formData.append("extraRoleIds", id))
    }

    const result = user ? await updateUser(user.id, formData) : await createUser(formData)

    if (result.success) {
      toast.success(user ? "Usuário atualizado" : "Usuário criado")
      reset()
      onSuccess()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
    setLoading(false)
  }

  function handleCancel() {
    reset()
    onCancel()
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <DialogBody>
        <div className="flex items-center gap-2">
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Checkbox id="status" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
            )}
          />
          <Label htmlFor="status">Usuário ativo</Label>
        </div>
        <div className="flex items-center gap-2">
          <Controller
            control={control}
            name="changePassword"
            render={({ field }) => (
              <Checkbox
                id="changePassword"
                checked={field.value ?? false}
                onCheckedChange={(v) => field.onChange(v === true)}
              />
            )}
          />
          <Label htmlFor="changePassword">Forçar redefinição de senha no próximo login</Label>
        </div>
        <Field>
          <FieldLabel htmlFor="name">Nome</FieldLabel>
          <Input id="name" {...register("name")} placeholder="Nome completo" aria-invalid={!!errors.name} />
          <FieldError errors={[errors.name]} />
        </Field>
        <Field>
          <FieldLabel htmlFor="email">E-mail</FieldLabel>
          <Input
            id="email"
            type="email"
            {...register("email")}
            placeholder="email@exemplo.com"
            aria-invalid={!!errors.email}
          />
          <FieldError errors={[errors.email]} />
        </Field>
        {!user && (
          <Field>
            <FieldLabel htmlFor="password">Senha</FieldLabel>
            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <PasswordInput
                  id="password"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="Senha de acesso"
                  aria-invalid={!!errors.password}
                  showStrength
                />
              )}
            />
            <FieldError errors={[errors.password]} />
          </Field>
        )}
        <div className="w-[30%] space-y-2">
          <Label htmlFor="role">Perfil</Label>
          <Select
            items={[
              { value: "ADMIN", label: "Administrador" },
              { value: "MANAGER", label: "Gerente" },
              { value: "USER", label: "Usuário" },
            ]}
            defaultValue={user?.role || "USER"}
            onValueChange={(v) => setValue("role", v || "USER")}
          >
            <SelectTrigger>
              <SelectValue placeholder="Selecione o perfil" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ADMIN">Administrador</SelectItem>
              <SelectItem value="MANAGER">Gerente</SelectItem>
              <SelectItem value="USER">Usuário</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {roles && roles.length > 0 && (
          <div className="space-y-2">
            <Label>Papéis adicionais</Label>
            <p className="text-sm text-muted-foreground">
              Somam suas permissões às do perfil. Papéis com permissões que você não tem ficam bloqueados.
            </p>
            <Controller
              control={control}
              name="extraRoleIds"
              render={({ field }) => {
                const value = field.value ?? []
                return (
                  <div className="flex flex-col gap-1.5 rounded-lg border p-2">
                    {roles.map((role) => {
                      const checked = value.includes(role.id)
                      return (
                        <div key={role.id} className="flex items-center gap-2">
                          <Checkbox
                            id={`extra-role-${role.id}`}
                            checked={checked}
                            // Unticking is always allowed; adding needs the caller to hold the role's permissions.
                            disabled={!role.assignable && !checked}
                            onCheckedChange={(v) =>
                              field.onChange(v === true ? [...value, role.id] : value.filter((id) => id !== role.id))
                            }
                          />
                          <Label htmlFor={`extra-role-${role.id}`} className="cursor-pointer text-sm font-normal">
                            {role.name}
                            {role.description && (
                              <span className="ml-2 text-xs text-muted-foreground">{role.description}</span>
                            )}
                          </Label>
                        </div>
                      )
                    })}
                  </div>
                )
              }}
            />
          </div>
        )}
        {clients && (
          <div className="space-y-2">
            <Label>Clientes liberados</Label>
            <p className="text-sm text-muted-foreground">O usuário só visualiza dados dos clientes selecionados.</p>
            <Controller
              control={control}
              name="clientIds"
              render={({ field }) => (
                <ClientAccessPicker clients={clients} value={field.value ?? []} onChange={field.onChange} />
              )}
            />
          </div>
        )}
        {clients && branches && (
          <div className="space-y-2">
            <Label>Filiais liberadas</Label>
            <p className="text-sm text-muted-foreground">
              Opcional. Sem nenhuma filial marcada em um cliente, o usuário vê todas as filiais dele.
            </p>
            <Controller
              control={control}
              name="branchIds"
              render={({ field }) => (
                <BranchAccessPicker
                  clients={clients.filter((client) => selectedClientIds.includes(client.id))}
                  branches={branches}
                  value={field.value ?? []}
                  onChange={field.onChange}
                />
              )}
            />
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={handleCancel} disabled={loading}>
          Cancelar
        </Button>
        <Button type="submit" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
