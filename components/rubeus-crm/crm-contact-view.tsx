"use client"

import Link from "next/link"
import { useEffect, useMemo, useState, useTransition } from "react"
import { AlertTriangle, ArrowLeft, Loader2 } from "lucide-react"
import { listUsableRubeusCredentials } from "@/actions/admin/rubeus-credentials"
import { getCrmContact, listCrmContactEvents } from "@/actions/rubeus-crm"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatDocument, formatPhone } from "@/lib/masks"
import { formatBirthDate, formatMinutes } from "@/lib/rubeus-crm/format"
import { countOpportunities, groupByProcess } from "@/lib/rubeus-crm/group-opportunities"
import type { CrmContactDetail, CrmEvent, CrmOpportunity, CrmProcess } from "@/lib/rubeus-crm/types"
import { toast } from "@/lib/toast"
import { CrmRegistroDialog } from "./crm-registro-dialog"
import { Info, TextList, ValueList, yesNo } from "./value-list"

interface Props {
  clientId: string
  contactId: string
  channelId: string | null
}

const NO_ACCOUNT = "none"
const dash = (v: string | null | undefined) => v || "—"
const GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-4"

type Loaded = { contact: CrmContactDetail | null; opportunities: CrmOpportunity[]; processes: CrmProcess[] | null; warning?: string }

export function CrmContactView({ clientId, contactId, channelId }: Props) {
  const [accounts, setAccounts] = useState<{ id: string; name: string; email: string }[] | null>(null)
  const [accountId, setAccountId] = useState(NO_ACCOUNT)
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [events, setEvents] = useState<CrmEvent[] | null>(null)
  const [loadingEvents, startEvents] = useTransition()
  const [registro, setRegistro] = useState<{ id: string; title: string } | null>(null)

  // The saved Rubeus accounts the user may use; the first one is picked so the complete screen loads.
  useEffect(() => {
    let alive = true
    void listUsableRubeusCredentials().then((list) => {
      if (!alive) return
      setAccounts(list)
      setAccountId(list[0]?.id ?? NO_ACCOUNT)
    })
    return () => {
      alive = false
    }
  }, [])

  // One round per contact/account — never on re-render. With an account it is ONE request to the CRM.
  useEffect(() => {
    if (accounts === null) return
    let alive = true
    void getCrmContact({ clientId, channelId, contactId, credentialId: accountId === NO_ACCOUNT ? null : accountId }).then((res) => {
      if (!alive) return
      if (res.success) setData({ contact: res.contact, opportunities: res.opportunities, processes: res.processes, warning: res.warning })
      else setError(res.error)
    })
    return () => {
      alive = false
    }
  }, [accounts, accountId, clientId, channelId, contactId])

  const groups = useMemo(() => (data ? groupByProcess(data.opportunities, data.processes ?? undefined) : []), [data])
  const total = countOpportunities(groups)
  const c = data?.contact
  const credentialId = accountId === NO_ACCOUNT ? null : accountId
  const accountItems = [{ value: NO_ACCOUNT, label: "Sem conta (API pública — dados básicos)" }, ...(accounts ?? []).map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))]

  function loadEvents() {
    if (!credentialId) return
    startEvents(async () => {
      const res = await listCrmContactEvents({ clientId, channelId, contactId, credentialId })
      if (res.success) setEvents(res.events)
      else toast.error(res.error)
    })
  }

  return (
    <>
      <PageHeader title={c ? c.nome : "Contato no CRM"} description={c?.nomeSocial ? `Nome social: ${c.nomeSocial}` : undefined}>
        <Button variant="outline" nativeButton={false} render={<Link href="/rubeus/crm" />}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Voltar à busca
        </Button>
      </PageHeader>

      <div className="mb-4 max-w-xl">
        <p className="mb-1 text-xs text-muted-foreground">Conta Rubeus (dados completos e permissões por processo)</p>
        <Select items={accountItems} value={accountId} onValueChange={(v) => {
            if (!v) return
            setAccountId(v)
            setData(null)
            setError(null)
            setEvents(null)
          }}>
          <SelectTrigger className="w-full">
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
      </div>

      {error ? (
        <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">{error}</p>
      ) : !data ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : !c ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">Contato não encontrado no CRM.</p>
      ) : (
        <>
          {data.warning && (
            <p className="mb-4 flex items-start gap-2 rounded-md border p-3 text-sm text-muted-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {data.warning}
            </p>
          )}
          {c.source === "public" && !data.warning && (
            <p className="mb-4 text-xs text-muted-foreground">Dados básicos da API pública. Escolha uma conta Rubeus para ver a ficha completa e os processos permitidos.</p>
          )}
          <Tabs defaultValue="basic">
            <TabsList className="flex-wrap">
              <TabsTrigger value="basic">Dados básicos</TabsTrigger>
              <TabsTrigger value="contacts">Contatos</TabsTrigger>
              <TabsTrigger value="address">Endereço</TabsTrigger>
              <TabsTrigger value="more">Mais informações</TabsTrigger>
              <TabsTrigger value="custom">Campos personalizados ({c.camposPersonalizados.length})</TabsTrigger>
              <TabsTrigger value="lgpd">LGPD</TabsTrigger>
              <TabsTrigger value="opportunities">Oportunidades ({total})</TabsTrigger>
              <TabsTrigger value="events">Eventos</TabsTrigger>
            </TabsList>

            <TabsContent value="basic" className="pt-4">
              <dl className={GRID}>
                <Info label="Código externo">{dash(c.codigo)}</Info>
                <Info label="Nome">{c.nome}</Info>
                <Info label="Nome social">{dash(c.nomeSocial)}</Info>
                <Info label="Tipo de contato relacionado">{c.tiposPessoas.length ? c.tiposPessoas.join(", ") : "—"}</Info>
                <Info label="Gênero">{dash(c.sexo)}</Info>
                <Info label="Data de nascimento">{dash(formatBirthDate(c.nascimento))}</Info>
                <Info label="Natureza jurídica">{dash(c.naturezaJuridica)}</Info>
                <Info label="CPF">{c.cpf ? formatDocument(c.cpf) : "—"}</Info>
                {c.cnpj && <Info label="CNPJ">{formatDocument(c.cnpj)}</Info>}
                <Info label="Estado civil">{dash(c.estadoCivil)}</Info>
                <Info label="Cor/Raça">{dash(c.cor)}</Info>
                <Info label="Canal">{dash(c.origem)}</Info>
                <Info label="Nacionalidade">{dash(c.nacionalidade)}</Info>
                <Info label="Naturalidade">{dash(c.naturalidade)}</Info>
              </dl>
            </TabsContent>

            <TabsContent value="contacts" className="pt-4">
              <dl className="grid gap-6 sm:grid-cols-2">
                <Info label="Telefones">
                  <ValueList items={c.phones.map((p) => ({ ...p, value: formatPhone(p.value) }))} />
                </Info>
                <Info label="E-mails">
                  <ValueList items={c.emails} />
                </Info>
              </dl>
            </TabsContent>

            <TabsContent value="address" className="pt-4">
              <dl className={GRID}>
                <Info label="Endereço">{dash(c.endereco)}</Info>
                <Info label="Número">{dash(c.numero)}</Info>
                <Info label="Bairro">{dash(c.bairro)}</Info>
                <Info label="Cidade">{dash(c.cidade)}</Info>
                <Info label="CEP">{dash(c.cep)}</Info>
              </dl>
            </TabsContent>

            <TabsContent value="more" className="pt-4">
              <dl className={GRID}>
                <Info label="Origens">
                  <TextList items={c.origens.map((o) => o.titulo)} />
                </Info>
                <Info label="Tags">
                  <TextList items={c.tags} />
                </Info>
                <Info label="Grau de instrução">{dash(c.grauInstrucao)}</Info>
                <Info label="Profissão">{dash(c.profissao)}</Info>
                <Info label="Escola de origem">{dash(c.escolaOrigem)}</Info>
                <Info label="Ano de formação">{dash(c.anoFormacao)}</Info>
                <Info label="Aluno">{yesNo(c.aluno)}</Info>
                <Info label="Ex-aluno">{yesNo(c.exAluno)}</Info>
                <Info label="Canhoto">{yesNo(c.canhoto)}</Info>
                <Info label="Solicitou não receber e-mails">{yesNo(c.naoPermitirComunicacao)}</Info>
                <Info label="Deficiências">
                  <TextList items={c.deficiencias} />
                </Info>
                <Info label="Contato mesclado">{yesNo(c.mesclada)}</Info>
              </dl>
            </TabsContent>

            <TabsContent value="custom" className="pt-4">
              {c.camposPersonalizados.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sem campos personalizados do contato.</p>
              ) : (
                <dl className={GRID}>
                  {c.camposPersonalizados.map((f) => (
                    <Info key={f.nome} label={f.nome}>
                      {dash(f.valor)}
                    </Info>
                  ))}
                </dl>
              )}
            </TabsContent>

            <TabsContent value="lgpd" className="pt-4">
              <dl className="grid gap-6 sm:grid-cols-2">
                <Info label="Base legal para processar os dados do contato">
                  <TextList items={c.basesLegais} />
                </Info>
                <Info label="Assinaturas da comunicação">
                  <TextList items={c.assinaturas} />
                </Info>
              </dl>
            </TabsContent>

            <TabsContent value="opportunities" className="pt-4">
              {data.processes === null && groups.length > 0 && (
                <p className="mb-3 text-xs text-muted-foreground">Permissões por processo não verificadas (sem conta Rubeus): mostrando todos os processos do contato.</p>
              )}
              {groups.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sem oportunidades{data.processes ? " nos processos que esta conta pode ver" : ""}.</p>
              ) : (
                <Tabs defaultValue={groups[0].id}>
                  <TabsList className="flex-wrap">
                    {groups.map((g) => (
                      <TabsTrigger key={g.id} value={g.id}>
                        {g.nome} ({g.opportunities.length})
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {groups.map((g) => (
                    <TabsContent key={g.id} value={g.id} className="pt-3">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Curso</TableHead>
                            <TableHead>Processo seletivo</TableHead>
                            <TableHead>Etapa</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Origem</TableHead>
                            <TableHead>Local de oferta</TableHead>
                            <TableHead>Unidade</TableHead>
                            <TableHead>Responsável</TableHead>
                            <TableHead>Na etapa há</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {g.opportunities.map((o) => (
                            <TableRow key={o.id}>
                              <TableCell className="font-medium">
                                <button
                                  type="button"
                                  className="text-left underline underline-offset-2 hover:text-primary"
                                  onClick={() => setRegistro({ id: o.id, title: o.curso ?? `Registro ${o.id}` })}
                                >
                                  {o.curso ?? `Registro ${o.id}`}
                                </button>
                              </TableCell>
                              <TableCell>{dash(o.processoSeletivo)}</TableCell>
                              <TableCell>{dash(o.etapa)}</TableCell>
                              <TableCell>{dash(o.status)}</TableCell>
                              <TableCell>{dash(o.origem)}</TableCell>
                              <TableCell>{dash(o.localOferta)}</TableCell>
                              <TableCell>{dash(o.unidade)}</TableCell>
                              <TableCell>{dash(o.responsavel)}</TableCell>
                              <TableCell>{dash(formatMinutes(o.minutosEtapa))}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TabsContent>
                  ))}
                </Tabs>
              )}
            </TabsContent>

            <TabsContent value="events" className="space-y-3 pt-4">
              <p className="text-sm text-muted-foreground">
                Os eventos não existem na API pública do CRM: a consulta usa a conta Rubeus escolhida acima e faz uma única requisição. Ordem: do mais antigo para o mais recente (por momento).
              </p>
              {events === null &&
                (credentialId ? (
                  <Button onClick={loadEvents} disabled={loadingEvents}>
                    {loadingEvents && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Carregar eventos
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">Escolha uma conta Rubeus acima para consultar os eventos.</p>
                ))}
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
                        <TableCell className="max-w-96 truncate" title={e.descricao ?? undefined}>
                          {dash(e.descricao)}
                        </TableCell>
                        <TableCell>{dash(e.origem)}</TableCell>
                        <TableCell>{dash(e.usuario)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}

      {registro && (
        <CrmRegistroDialog
          key={registro.id}
          clientId={clientId}
          channelId={channelId}
          credentialId={credentialId}
          registroId={registro.id}
          title={registro.title}
          onClose={() => setRegistro(null)}
        />
      )}
    </>
  )
}
