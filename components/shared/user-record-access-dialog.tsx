"use client"

import { useDeferredValue, useEffect, useMemo, useState } from "react"
import { Loader2, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getUserRecordAccess, setUserRecordAccess, type UserRecordAccessData } from "@/actions/admin/record-access"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { RecordAccessEntity } from "@/generated/prisma/client"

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
  open: boolean
  onOpenChange: (open: boolean) => void
  userId?: string
  userName?: string
}

/**
 * "Liberar registros": the admin ticks which records of each module (templates, report rules, sheet
 * syncs, mapper projects, Rubeus accounts, share links) this user may also work on. The user's own
 * records are always theirs and show as "Dono".
 */
export function UserRecordAccessDialog({ open, onOpenChange, userId, userName }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        {/* Mounted only while open: the state (and the fetch) start fresh for every user it is opened for. */}
        {open && userId && (
          <RecordAccessBody key={userId} userId={userId} userName={userName} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RecordAccessBody({ userId, userName, onClose }: { userId: string; userName?: string; onClose: () => void }) {
  const [data, setData] = useState<UserRecordAccessData | null>(null)
  const [initial, setInitial] = useState<Selection | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<RecordAccessEntity>("MESSAGE_TEMPLATE")
  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)

  // Loaded when the dialog opens so nothing is fetched for users nobody opens.
  useEffect(() => {
    let cancelled = false
    void getUserRecordAccess(userId).then((result) => {
      if (cancelled) return
      if (!result.success) {
        setError(result.error)
        return
      }
      setData(result.data)
      const current = selectionFrom(result.data)
      setInitial(current)
      setSelection(structuredClone(current))
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  const rows = useMemo(() => {
    if (!data) return []
    const term = normalize(deferredSearch)
    const list = data[tab]
    if (!term) return list
    return list.filter((r) => normalize(`${r.label} ${r.detail ?? ""} ${r.ownerName ?? ""}`).includes(term))
  }, [data, tab, deferredSearch])

  function toggle(entity: RecordAccessEntity, id: string) {
    setSelection((prev) => {
      if (!prev) return prev
      const next = new Set(prev[entity])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { ...prev, [entity]: next }
    })
  }

  const dirty = useMemo(() => {
    if (!initial || !selection) return [] as RecordAccessEntity[]
    return SECTIONS.map((s) => s.entity).filter((entity) => {
      const a = initial[entity]
      const b = selection[entity]
      return a.size !== b.size || [...a].some((id) => !b.has(id))
    })
  }, [initial, selection])

  async function handleSave() {
    if (!selection) return
    setSaving(true)
    let failed: string | null = null
    for (const entity of dirty) {
      const result = await setUserRecordAccess(userId, entity, [...selection[entity]])
      if (!result.success) {
        failed = result.error
        break
      }
    }
    setSaving(false)
    if (failed) {
      toast.error(failed)
      return
    }
    toast.success("Registros liberados atualizados")
    onClose()
  }

  const loading = !data && !error

  return (
    <>
      <DialogHeader>
        <DialogTitle>Liberar registros para {userName}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <p className="text-sm text-muted-foreground">
          Marque os registros que este usuário também pode ver, usar, editar e excluir, além dos que ele mesmo criou.
          Contas Rubeus liberadas podem ser usadas para login (a senha nunca é exibida).
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {loading && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}
        {data && selection && (
          <Tabs value={tab} onValueChange={(value: string) => setTab(value as RecordAccessEntity)}>
            <TabsList>
              {SECTIONS.map(({ entity, label }) => (
                <TabsTrigger key={entity} value={entity}>
                  {label}
                  {selection[entity].size > 0 && <Badge variant="outline">{selection[entity].size}</Badge>}
                </TabsTrigger>
              ))}
            </TabsList>
            <div className="relative mt-3">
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
                <div className="mt-3 max-h-[40vh] space-y-1.5 overflow-y-auto">
                  {rows.length === 0 ? (
                    <p className="p-4 text-center text-sm text-muted-foreground">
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
                            checked ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted"
                          )}
                        >
                          <Checkbox
                            checked={checked}
                            disabled={record.owned}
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
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button type="button" onClick={handleSave} disabled={saving || dirty.length === 0}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvar
        </Button>
      </DialogFooter>
    </>
  )
}
