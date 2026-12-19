"use client"

import { useDeferredValue, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Loader2, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ActionBar } from "@/components/shared/action-bar"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { setUserRecordAccess, type UserRecordAccessData } from "@/actions/admin/record-access"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { RecordAccessEntity } from "@/generated/prisma/client"

const LIST_HREF = "/admin/users"

const SECTIONS: { entity: RecordAccessEntity; label: string; empty: string }[] = [
  { entity: "MESSAGE_TEMPLATE", label: "Templates de mensagem", empty: "Nenhum template cadastrado." },
  { entity: "REPORT_SCHEDULE", label: "Envio de relatórios", empty: "Nenhuma regra de envio cadastrada." },
  { entity: "SHEET_SYNC", label: "Planilhas Google", empty: "Nenhuma planilha cadastrada." },
  { entity: "MAPEADOR_PROJETO", label: "Mapeador", empty: "Nenhum projeto cadastrado." },
  { entity: "RUBEUS_CREDENTIAL", label: "Contas Rubeus", empty: "Nenhuma conta Rubeus cadastrada." },
  { entity: "SHARE_LINK", label: "Links partilháveis", empty: "Nenhum link cadastrado." },
]

type Selection = Record<RecordAccessEntity, Set<string>>

function normalize(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
}

function selectionFrom(data: UserRecordAccessData): Selection {
  const result = {} as Selection
  for (const { entity } of SECTIONS) result[entity] = new Set(data[entity].filter((r) => r.granted).map((r) => r.id))
  return result
}

interface Props {
  userId: string
  userName: string
  data: UserRecordAccessData
}

/**
 * "Liberar registros" (Usuários > ações): the admin ticks which records of each module (templates,
 * report rules, sheet syncs, mapper projects, Rubeus accounts, share links) this user may also work
 * on. The user's own records are always theirs and show as "Dono".
 */
export function UserRecordAccessPage({ userId, userName, data }: Props) {
  const router = useRouter()
  const [initial, setInitial] = useState<Selection>(() => selectionFrom(data))
  const [selection, setSelection] = useState<Selection>(() => selectionFrom(data))
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<RecordAccessEntity>("MESSAGE_TEMPLATE")
  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)

  const rows = useMemo(() => {
    const term = normalize(deferredSearch)
    const list = data[tab]
    if (!term) return list
    return list.filter((r) => normalize(`${r.label} ${r.detail ?? ""} ${r.ownerName ?? ""}`).includes(term))
  }, [data, tab, deferredSearch])

  function toggle(entity: RecordAccessEntity, id: string) {
    setSelection((prev) => {
      const next = new Set(prev[entity])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { ...prev, [entity]: next }
    })
  }

  const changed = useMemo(
    () =>
      SECTIONS.map((s) => s.entity).filter((entity) => {
        const a = initial[entity]
        const b = selection[entity]
        return a.size !== b.size || [...a].some((id) => !b.has(id))
      }),
    [initial, selection]
  )
  const dirty = changed.length > 0
  // Discarding goes back to what was loaded: Next keeps the page alive after we leave it.
  const { guard, confirm } = useLeaveGuard(dirty && !saving, {
    onDiscard: () => {
      setSelection(initial)
      setSearch("")
    },
  })

  async function handleSave() {
    setSaving(true)
    let failed: string | null = null
    for (const entity of changed) {
      const result = await setUserRecordAccess(userId, entity, [...selection[entity]])
      if (!result.success) {
        failed = result.error
        break
      }
    }
    if (failed) {
      setSaving(false)
      toast.error(failed)
      return
    }
    toast.success("Registros liberados atualizados")
    setInitial(selection)
    router.push(LIST_HREF)
  }

  const leave = () => guard(() => router.push(LIST_HREF))

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-2 border-b pb-4">
        <WithTooltip label="Voltar">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Voltar" onClick={leave}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </WithTooltip>
        <h1 className="text-lg font-bold">Liberar registros para {userName}</h1>
        <ActionBar className="max-md:w-full md:ml-auto">
          {dirty && <span className="text-xs text-muted-foreground max-md:col-span-2">Alterações não salvas</span>}
          <Button type="button" variant="outline" onClick={leave} disabled={saving}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving || !dirty}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </ActionBar>
      </div>

      <p className="text-sm text-muted-foreground">
        Marque os registros que este usuário também pode ver, usar, editar e excluir, além dos que ele mesmo criou.
        Contas Rubeus liberadas podem ser usadas para login (a senha nunca é exibida).
      </p>

      <Tabs value={tab} onValueChange={(value: string) => setTab(value as RecordAccessEntity)}>
        <TabsList>
          {SECTIONS.map(({ entity, label }) => (
            <TabsTrigger key={entity} value={entity}>
              {label}
              {selection[entity].size > 0 && <Badge variant="outline">{selection[entity].size}</Badge>}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="relative mt-3 max-w-md">
          <Search className="pointer-events-none absolute left-2 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar registro ou dono..."
            aria-label="Buscar registro"
            className="pl-7"
          />
        </div>
        {SECTIONS.map(({ entity, empty }) => (
          <TabsContent key={entity} value={entity}>
            <div className="mt-3 grid gap-1.5 md:grid-cols-2">
              {rows.length === 0 ? (
                <p className="p-4 text-center text-sm text-muted-foreground md:col-span-2">
                  {data[entity].length === 0 ? empty : "Nenhum registro encontrado."}
                </p>
              ) : (
                rows.map((record) => {
                  const checked = record.owned || selection[entity].has(record.id)
                  return (
                    <label
                      key={record.id}
                      className={cn(
                        "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors",
                        record.owned ? "cursor-default opacity-70" : "cursor-pointer",
                        checked ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
                      )}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={record.owned || saving}
                        onCheckedChange={() => toggle(entity, record.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium" title={record.label}>
                          {record.label}
                        </span>
                        {record.detail && (
                          <span className="block truncate text-xs text-muted-foreground">{record.detail}</span>
                        )}
                      </span>
                      {record.owned ? (
                        <Badge variant="outline">Dono</Badge>
                      ) : (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {record.ownerName ? `de ${record.ownerName}` : "sem dono"}
                        </span>
                      )}
                    </label>
                  )
                })
              )}
            </div>
          </TabsContent>
        ))}
      </Tabs>

      {confirm}
    </div>
  )
}
