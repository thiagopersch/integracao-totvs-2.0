"use client"

import { useEffect, useState } from "react"
import { getCrmRegistro } from "@/actions/rubeus-crm"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { formatBirthDate, formatMoment } from "@/lib/rubeus-crm/format"
import type { CrmRegistroDetail } from "@/lib/rubeus-crm/types"
import { Info, ValueList } from "./value-list"

interface Props {
  clientId: string
  channelId: string | null
  credentialId: string | null
  registroId: string
  title: string
  onClose: () => void
}

const SECTION = "mb-3 font-heading text-sm font-semibold"

/** Everything the CRM knows about one registro (opportunity): fields, context, custom fields, people and history. */
export function CrmRegistroDialog({ clientId, channelId, credentialId, registroId, title, onClose }: Props) {
  const [registro, setRegistro] = useState<CrmRegistroDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showEmpty, setShowEmpty] = useState(false)

  useEffect(() => {
    let alive = true
    void getCrmRegistro({ clientId, channelId, credentialId, registroId }).then((res) => {
      if (!alive) return
      if (res.success) setRegistro(res.registro)
      else setError(res.error)
    })
    return () => {
      alive = false
    }
  }, [clientId, channelId, credentialId, registroId])

  const show = (v: string, kind: "text" | "moment" | "date") => (!v ? "—" : kind === "moment" ? (formatMoment(v) ?? v) : kind === "date" ? (formatBirthDate(v) ?? v) : v)
  const custom = registro ? registro.customFields.filter((c) => showEmpty || c.valor) : []

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} dirty={false}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-6">
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : !registro ? (
            <div className="space-y-2">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : (
            <>
              <section>
                <h3 className={SECTION}>Dados do registro</h3>
                <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {registro.fields.map((f) => (
                    <Info key={f.key} label={f.label}>
                      {f.key === "responsavelEmail" && f.value ? <span className="break-all">{f.value}</span> : show(f.value, f.kind)}
                    </Info>
                  ))}
                </dl>
              </section>

              {registro.contexto.length > 0 && (
                <section>
                  <h3 className={SECTION}>Contexto</h3>
                  <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
                    {registro.contexto.map((c) => (
                      <Info key={c.label} label={c.label}>
                        {c.value}
                      </Info>
                    ))}
                  </dl>
                </section>
              )}

              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-semibold">Campos personalizados ({registro.customFields.filter((c) => c.valor).length} preenchidos de {registro.customFields.length})</h3>
                  <div className="flex items-center gap-2">
                    <Switch id="reg-empty" checked={showEmpty} onCheckedChange={setShowEmpty} />
                    <Label htmlFor="reg-empty">Mostrar vazios</Label>
                  </div>
                </div>
                {custom.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum campo personalizado preenchido.</p>
                ) : (
                  <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {custom.map((c) => (
                      <Info key={c.nome} label={c.nome}>
                        {/^https?:\/\//.test(c.valor) ? (
                          <a href={c.valor} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
                            {c.valor}
                          </a>
                        ) : (
                          <span className="break-words">{c.valor || "—"}</span>
                        )}
                      </Info>
                    ))}
                  </dl>
                )}
              </section>

              {registro.people.length > 0 && (
                <section>
                  <h3 className={SECTION}>Pessoas vinculadas</h3>
                  <div className="space-y-3">
                    {registro.people.map((p) => (
                      <dl key={p.nome} className="grid gap-4 rounded-md border p-3 sm:grid-cols-3">
                        <Info label="Nome">
                          {p.nome}
                          {p.principal && <span className="ml-1 italic text-muted-foreground">(principal)</span>}
                        </Info>
                        <Info label="E-mails">
                          <ValueList items={p.emails} />
                        </Info>
                        <Info label="Telefones">
                          <ValueList items={p.phones} />
                        </Info>
                      </dl>
                    ))}
                  </div>
                </section>
              )}

              {registro.history.length > 0 && (
                <section>
                  <h3 className={SECTION}>Histórico de responsáveis e fluxos</h3>
                  <ul className="space-y-1 text-sm">
                    {registro.history.map((h, i) => (
                      <li key={i}>
                        <b>{formatMoment(h.momento) ?? "—"}</b> — {h.persona ?? "Sem fluxo"} · responsável: {h.responsavel ?? "—"} · usuário: {h.usuario ?? "—"}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>
              Fechar
            </Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
