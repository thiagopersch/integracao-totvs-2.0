"use client"

import Link from "next/link"
import { useEffect, useState, useTransition } from "react"
import { ArrowLeft, Loader2 } from "lucide-react"
import { listUsableRubeusCredentials } from "@/actions/admin/rubeus-credentials"
import { getCrmContact, listCrmContactEvents } from "@/actions/rubeus-crm"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { CrmContactDetail, CrmEvent, CrmOpportunity } from "@/lib/rubeus-crm/types"
import { formatDocument, formatPhone } from "@/lib/masks"
import { toast } from "@/lib/toast"

interface Props {
  clientId: string
  contactId: string
  channelId: string | null
}

const dash = (v: string | null | undefined) => v || "—"

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{dash(value)}</dd>
    </div>
  )
}

export function CrmContactView({ clientId, contactId, channelId }: Props) {
  const [data, setData] = useState<{ contact: CrmContactDetail | null; opportunities: CrmOpportunity[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [events, setEvents] = useState<CrmEvent[] | null>(null)
  const [accounts, setAccounts] = useState<{ id: string; name: string; email: string }[]>([])
  const [accountId, setAccountId] = useState("")
  const [loadingEvents, startEvents] = useTransition()

  // One round (two CRM requests, spaced out by the server) when the page opens — never on re-render.
  useEffect(() => {
    let alive = true
    void getCrmContact({ clientId, channelId, contactId }).then((res) => {
      if (!alive) return
      if (res.success) setData({ contact: res.contact, opportunities: res.opportunities })
      else setError(res.error)
    })
    void listUsableRubeusCredentials().then((list) => alive && (setAccounts(list), setAccountId(list[0]?.id ?? "")))
    return () => {
      alive = false
    }
  }, [clientId, channelId, contactId])

  function loadEvents() {
    startEvents(async () => {
      const res = await listCrmContactEvents({ clientId, channelId, contactId, credentialId: accountId })
      if (res.success) setEvents(res.events)
      else toast.error(res.error)
    })
  }

  const c = data?.contact
  const accountItems = accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))

  return (
    <>
      <PageHeader title={c ? c.nome : "Contato no CRM"} description={c?.nomeSocial ? `Nome social: ${c.nomeSocial}` : undefined}>
        <Button variant="outline" nativeButton={false} render={<Link href="/rubeus/crm" />}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Voltar à busca
        </Button>
      </PageHeader>

      {error ? (
        <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">{error}</p>
      ) : !data ? (
        <div className="space-y-2">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : !c ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">Contato não encontrado no CRM.</p>
      ) : (
        <Tabs defaultValue="opportunities">
          <dl className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Info label="Código" value={c.codigo} />
            <Info label="CPF" value={c.cpf ? formatDocument(c.cpf) : null} />
            <Info label="Nascimento" value={c.nascimento} />
            <Info label="Origem" value={c.origem} />
            <Info label="E-mail" value={c.email} />
            <Info label="Outros e-mails" value={c.emailsSecundarios.join(", ")} />
            <Info label="Telefone" value={c.telefone ? formatPhone(c.telefone) : null} />
            <Info label="Outros telefones" value={c.telefonesSecundarios.join(", ")} />
            <Info label="Cidade" value={c.cidade} />
            <Info label="Endereço" value={c.endereco} />
            <Info label="Tags" value={c.tags.join(", ")} />
          </dl>
          <TabsList>
            <TabsTrigger value="opportunities">Oportunidades ({data.opportunities.length})</TabsTrigger>
            <TabsTrigger value="events">Eventos</TabsTrigger>
            <TabsTrigger value="custom">Campos personalizados ({c.camposPersonalizados.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="opportunities">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Curso</TableHead>
                  <TableHead>Processo seletivo</TableHead>
                  <TableHead>Etapa</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Origem</TableHead>
                  <TableHead>Unidade</TableHead>
                  <TableHead>Responsável</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.opportunities.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground">
                      Sem oportunidades.
                    </TableCell>
                  </TableRow>
                )}
                {data.opportunities.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-medium">{dash(o.curso)}</TableCell>
                    <TableCell>{dash(o.processoSeletivo)}</TableCell>
                    <TableCell>{dash(o.etapa)}</TableCell>
                    <TableCell>{dash(o.status)}</TableCell>
                    <TableCell>{dash(o.origem)}</TableCell>
                    <TableCell>{dash(o.unidade)}</TableCell>
                    <TableCell>{dash(o.responsavel)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TabsContent>

          <TabsContent value="events" className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Os eventos não existem na API pública do CRM: a consulta entra uma vez no CRM com <b>sua conta Rubeus salva</b> (senha não é guardada) e faz uma única requisição. Ordem: do mais antigo para o mais recente (por momento).
            </p>
            {events === null && (
              <div className="flex flex-wrap items-center gap-2">
                {accounts.length === 0 ? (
                  <span className="text-sm text-muted-foreground">Cadastre uma conta em Rubeus → Contas Rubeus para consultar eventos.</span>
                ) : (
                  <>
                    <Select items={accountItems} value={accountId} onValueChange={(v) => v && setAccountId(v)}>
                      <SelectTrigger className="w-80 max-w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {accountItems.map((i) => (
                          <SelectItem key={i.value} value={i.value}>
                            {i.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button onClick={loadEvents} disabled={loadingEvents || !accountId}>
                      {loadingEvents && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Carregar eventos
                    </Button>
                  </>
                )}
              </div>
            )}
            {loadingEvents && <Skeleton className="h-32 w-full" />}
            {events && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Momento</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>Origem</TableHead>
                    <TableHead>Usuário</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground">
                        Nenhum evento retornado.
                      </TableCell>
                    </TableRow>
                  )}
                  {events.map((e, i) => (
                    <TableRow key={`${e.id}-${i}`}>
                      <TableCell className="whitespace-nowrap">{dash(e.momento)}</TableCell>
                      <TableCell>{dash(e.tipo)}</TableCell>
                      <TableCell className="max-w-96 truncate" title={e.descricao ?? undefined}>{dash(e.descricao)}</TableCell>
                      <TableCell>{dash(e.origem)}</TableCell>
                      <TableCell>{dash(e.usuario)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TabsContent>

          <TabsContent value="custom">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campo</TableHead>
                  <TableHead>Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {c.camposPersonalizados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={2} className="text-center text-muted-foreground">
                      Sem campos personalizados preenchidos.
                    </TableCell>
                  </TableRow>
                )}
                {c.camposPersonalizados.map((f) => (
                  <TableRow key={f.nome}>
                    <TableCell className="font-medium">{f.nome}</TableCell>
                    <TableCell>{f.valor}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TabsContent>
        </Tabs>
      )}
    </>
  )
}
