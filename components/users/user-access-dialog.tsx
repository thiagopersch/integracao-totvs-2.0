"use client"

import { useEffect, useState } from "react"
import { getUserAccess } from "@/actions/admin/users"
import { PermissionList } from "@/components/roles/permission-list"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { summarizePermissions } from "@/lib/permission-summary"

type Access = Extract<Awaited<ReturnType<typeof getUserAccess>>, { success: true }>

export function UserAccessDialog({ user, onClose }: { user: { id: string; name: string }; onClose: () => void }) {
  const [access, setAccess] = useState<Access | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    void getUserAccess(user.id).then((result) => (result.success ? setAccess(result) : setError(result.error ?? "Erro")))
  }, [user.id])

  return (
    <Dialog open dirty={false} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="break-words">O que {user.name} acessa</DialogTitle>
          <DialogDescription>Somente consulta: nada muda para o usuário.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-6">
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : !access ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <>
              <p className="break-words text-sm">
                <span className="font-medium">Papéis:</span> {access.roles.join(", ") || "nenhum"}
              </p>
              <p className="break-words text-sm">
                <span className="font-medium">Clientes liberados:</span> {access.clients.join(", ") || "nenhum"}
              </p>
              <section className="space-y-1">
                <h3 className="text-sm font-semibold">Menu que aparece</h3>
                {access.menu.map((group) => (
                  <p key={group.label} className="break-words text-sm">
                    <span className="font-medium">{group.label}:</span>{" "}
                    <span className="text-muted-foreground">{group.items.join(", ")}</span>
                  </p>
                ))}
              </section>
              <PermissionList title="Permissões" rows={summarizePermissions(access.permissions)} />
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
