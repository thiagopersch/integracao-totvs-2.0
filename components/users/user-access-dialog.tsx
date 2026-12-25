"use client"

import { useEffect, useState } from "react"
import { getUserAccess } from "@/actions/admin/users"
import { SectionTabs, type Section } from "@/components/shared/section-tabs"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { AccessPage } from "@/lib/permission-summary"
import { cn } from "@/lib/utils"

type Access = Extract<Awaited<ReturnType<typeof getUserAccess>>, { success: true }>

function Pages({ pages }: { pages: AccessPage[] }) {
  return (
    <ul className="space-y-2">
      {pages.map(({ page, actions }) => (
        <li key={page} className="rounded-lg border p-3">
          <p className="mb-2 text-sm font-medium">{page}</p>
          <div className="flex flex-wrap gap-1.5">
            {actions.map((action) => (
              <WithTooltip key={action.name} label={action.risk ?? undefined}>
                <span
                  className={cn(
                    "rounded-md border px-2 py-1 text-xs",
                    action.risk ? "border-destructive/50 bg-destructive/10 text-destructive" : "border-primary bg-primary/10"
                  )}
                >
                  {action.name}
                </span>
              </WithTooltip>
            ))}
          </div>
        </li>
      ))}
    </ul>
  )
}

function List({ items }: { items: string[] }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">Nenhum.</p>
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span key={item} className="rounded-md border px-2 py-1 text-sm">
          {item}
        </span>
      ))}
    </div>
  )
}

/** "Geral" (roles and clients) and one tab per menu module, with subtabs where the module has groups. */
function sectionsOf(access: Access): Section[] {
  return [
    {
      value: "general",
      label: "Resumo",
      items: [
        { value: "roles", label: "Papéis", content: <List items={access.roles} /> },
        { value: "clients", label: "Clientes liberados", content: <List items={access.clients} /> },
      ],
    },
    ...access.modules.map(({ module, subgroups }) => ({
      value: module,
      label: module,
      items: subgroups.map(({ subgroup, pages }) => ({ value: subgroup, label: subgroup, content: <Pages pages={pages} /> })),
    })),
  ]
}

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
            <SectionTabs sections={sectionsOf(access)} />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
