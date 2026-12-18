"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { AlertTriangle, ArrowLeft } from "lucide-react"
import { listUsableRubeusCredentials } from "@/actions/admin/rubeus-credentials"
import { getCrmContact } from "@/actions/rubeus-crm"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatDocument, formatPhone } from "@/lib/masks"
import { formatBirthDate } from "@/lib/rubeus-crm/format"
import type { CrmContactDetail, CrmOpportunity, CrmProcess } from "@/lib/rubeus-crm/types"
import { CrmRegistrosSection } from "./crm-registros-section"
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

  const c = data?.contact
  const credentialId = accountId === NO_ACCOUNT ? null : accountId
  const accountItems = [{ value: NO_ACCOUNT, label: "Sem conta (API pública — dados básicos)" }, ...(accounts ?? []).map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))]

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

          </Tabs>

          <Separator className="my-6" />

          <CrmRegistrosSection
            key={`${contactId}-${credentialId ?? "none"}`}
            clientId={clientId}
            contactId={contactId}
            channelId={channelId}
            credentialId={credentialId}
            opportunities={data.opportunities}
            processes={data.processes}
          />
        </>
      )}

    </>
  )
}
