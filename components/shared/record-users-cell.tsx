import { Badge } from "@/components/ui/badge"

export type RecordUserItem = { id: string; name: string; owner: boolean }

/**
 * "Usuários" column (admin only): who a record belongs to (the owner first) and the users an admin
 * released it to. Same look as the "Clientes" column of the users table.
 */
export function RecordUsersCell({ users, max = 2 }: { users: RecordUserItem[]; max?: number }) {
  if (users.length === 0) return <span className="text-muted-foreground text-sm">Ninguém</span>
  const shown = users.slice(0, max)
  const rest = users.length - shown.length
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((u) => (
        <Badge key={u.id} variant="outline" title={u.owner ? "Dono" : "Liberado"}>
          {u.name}
        </Badge>
      ))}
      {rest > 0 && (
        <Badge variant="outline" title={users.slice(max).map((u) => u.name).join(", ")}>
          +{rest}
        </Badge>
      )}
    </div>
  )
}
