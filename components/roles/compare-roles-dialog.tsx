"use client"

import { useEffect, useState } from "react"
import { listRolesWithPermissions } from "@/actions/admin/roles"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { PermissionList } from "@/components/roles/permission-list"
import { comparePermissions } from "@/lib/permission-summary"

type Role = Awaited<ReturnType<typeof listRolesWithPermissions>>[number]

function RolePicker({ label, roles, value, onChange }: { label: string; roles: Role[]; value: string; onChange: (id: string) => void }) {
  const items = roles.map((r) => ({ value: r.id, label: r.name }))
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={items} value={value} onValueChange={(v) => onChange(v ?? value)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function CompareRolesDialog({ onClose }: { onClose: () => void }) {
  const [roles, setRoles] = useState<Role[] | null>(null)
  const [leftId, setLeftId] = useState("")
  const [rightId, setRightId] = useState("")

  useEffect(() => {
    void listRolesWithPermissions().then((list) => {
      setRoles(list)
      setLeftId(list[0]?.id ?? "")
      setRightId(list[1]?.id ?? list[0]?.id ?? "")
    })
  }, [])

  const left = roles?.find((r) => r.id === leftId)
  const right = roles?.find((r) => r.id === rightId)
  const diff = left && right ? comparePermissions(left.permissions, right.permissions) : null

  return (
    <Dialog open dirty={false} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Comparar papéis</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-6">
          {!roles ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <RolePicker label="Papel" roles={roles} value={leftId} onChange={setLeftId} />
                <RolePicker label="Comparar com" roles={roles} value={rightId} onChange={setRightId} />
              </div>
              {diff && (
                <>
                  <p className="text-sm text-muted-foreground">{diff.shared} permissão(ões) em comum.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <PermissionList title={`Só em ${left!.name}`} rows={diff.onlyLeft} />
                    <PermissionList title={`Só em ${right!.name}`} rows={diff.onlyRight} />
                  </div>
                </>
              )}
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
