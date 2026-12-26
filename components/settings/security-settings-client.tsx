"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import { Loader2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SectionTabs, type Section as Tab } from "@/components/shared/section-tabs"
import { ActionBar } from "@/components/shared/action-bar"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import { toast } from "@/lib/toast"
import { saveSecuritySettings } from "@/actions/admin/security-settings"
import {
  SECURITY_NUMBER_FIELDS,
  SECURITY_TEMPLATE_FIELDS,
  SECURITY_TEXT_FIELDS,
  type SecurityTemplateKey,
  type SecurityBooleanKey,
  type SecurityNumberKey,
  type SecurityPolicy,
  type SecurityTextKey,
} from "@/lib/security-policy"

type NumberSpec = { key: SecurityNumberKey; label: string; help?: string }
type Section = {
  title: string
  description: string
  switches?: { key: SecurityBooleanKey; label: string; help?: string }[]
  numbers: NumberSpec[]
  texts?: {
    key: SecurityTextKey
    label: string
    help?: string
    rows?: number
    /** Placeholders the send fills, offered as buttons under the field. */
    variables: string[]
    /** Shown above the field: the message template that can replace this e-mail. */
    template?: { key: SecurityTemplateKey; label: string }
  }[]
}

const SECTIONS: Section[] = [
  {
    title: "Senhas",
    description: "Valem para toda senha escolhida a partir de agora.",
    numbers: [
      { key: "passwordMinLength", label: "Tamanho mínimo", help: "Maiúscula, minúscula, número e símbolo são sempre exigidos." },
      { key: "passwordHistoryCount", label: "Não repetir as últimas (senhas)", help: "0 desliga a regra." },
      { key: "passwordExpiryDays", label: "Expirar a cada (dias)", help: "0 desliga. Ao expirar, a troca é pedida no próximo login." },
      { key: "bcryptSaltRounds", label: "Custo do hash (bcrypt)", help: "Mais alto é mais seguro e mais lento." },
    ],
  },
  {
    title: "Esqueci minha senha",
    description: "Link enviado por e-mail para o próprio usuário redefinir a senha.",
    switches: [
      { key: "forgotPasswordEnabled", label: "Permitir redefinição pelo próprio usuário" },
      { key: "resetNotifyOnChange", label: "Avisar por e-mail quando a senha for alterada pelo link" },
      { key: "resetDisconnectGoogle", label: "Desconectar o Google Agenda ao redefinir pelo link" },
    ],
    numbers: [
      { key: "resetTokenTtlMinutes", label: "Validade do link (minutos)" },
      { key: "resetCooldownSeconds", label: "Intervalo entre pedidos (segundos)" },
      { key: "resetMaxPerEmailPerHour", label: "Pedidos por e-mail, por hora" },
      { key: "resetMaxPerIpPerHour", label: "Pedidos por IP, por hora" },
    ],
    texts: [
      {
        key: "resetEmailSubject",
        label: "Assunto do e-mail com o link",
        variables: ["nome", "minutos"],
        template: { key: "resetTemplateId", label: "Modelo de mensagem do e-mail com o link" },
      },
      { key: "resetEmailBody", label: "Texto do e-mail com o link", help: "{{link}} é obrigatório.", rows: 8, variables: ["nome", "minutos", "link"] },
      {
        key: "changedEmailSubject",
        label: "Assunto do aviso de senha alterada",
        variables: ["nome", "data"],
        template: { key: "changedTemplateId", label: "Modelo de mensagem do aviso de senha alterada" },
      },
      { key: "changedEmailBody", label: "Texto do aviso de senha alterada", rows: 4, variables: ["nome", "data"] },
    ],
  },
  {
    title: "Tentativas de login",
    description: "Ao passar do limite, o login fica bloqueado até a janela terminar.",
    numbers: [
      { key: "loginPerAccountMaxAttempts", label: "Tentativas por conta (qualquer IP)" },
      { key: "loginPerAccountWindowMinutes", label: "Janela por conta (minutos)" },
      { key: "loginPerIpMaxAttempts", label: "Tentativas por IP e conta" },
      { key: "loginPerIpWindowMinutes", label: "Janela por IP (minutos)" },
      { key: "changePasswordMaxAttempts", label: "Trocas de senha no perfil" },
      { key: "changePasswordWindowMinutes", label: "Janela da troca de senha (minutos)" },
    ],
  },
  {
    title: "Sessões",
    description: "Por quanto tempo um acesso continua válido sem novo login.",
    numbers: [
      { key: "sessionIdleHours", label: "Encerrar sessão web após inatividade (horas)", help: "168 horas = 7 dias." },
      { key: "mobileTokenDays", label: "Validade do acesso no aplicativo (dias)" },
      { key: "sharePinLockMinutes", label: "Bloqueio do PIN de link compartilhado (minutos)" },
    ],
  },
  {
    title: "Contas sem uso e histórico",
    description: "Limpeza diária. 0 mantém tudo, como é hoje. O que for apagado não volta.",
    numbers: [
      { key: "inactivateUsersAfterDays", label: "Inativar usuário sem acesso há (dias)", help: "Administradores nunca são inativados. Mínimo 30 quando ligado." },
      { key: "soapLogRetentionDays", label: "Apagar log SOAP com mais de (dias)", help: "Mínimo 30 quando ligado." },
      { key: "auditLogRetentionDays", label: "Apagar auditoria com mais de (dias)", help: "Mínimo 90 quando ligado." },
      { key: "emailLogRetentionDays", label: "Apagar log de e-mail com mais de (dias)", help: "Mínimo 30 quando ligado." },
      { key: "apiLogRetentionDays", label: "Apagar log de integrações com mais de (dias)", help: "Mínimo 30 quando ligado." },
      { key: "notificationRetentionDays", label: "Apagar notificações com mais de (dias)", help: "Mínimo 30 quando ligado." },
    ],
  },
  {
    title: "Avisos",
    description: "Notificação no sistema para os administradores. 0 desliga.",
    numbers: [
      { key: "contractExpiryAlertDays", label: "Avisar contrato que termina em até (dias)", help: "Um aviso por contrato e data de término." },
      { key: "tbcMonitorMinutes", label: "Verificar se o TBC responde a cada (minutos)", help: "Sem usuário nem senha. Avisa após duas falhas seguidas. Mínimo 15 quando ligado." },
    ],
  },
  {
    title: "Verificação em duas etapas",
    description:
      "Código além da senha: aplicativo autenticador (cada um ativa no Perfil) ou e-mail. Vale também no app do celular. Para exigir, o envio de e-mail precisa estar funcionando.",
    switches: [
      { key: "twoFactorEnabled", label: "Permitir a verificação em duas etapas" },
      { key: "twoFactorRequiredAdmins", label: "Exigir de administradores e gerentes" },
      { key: "twoFactorRequiredAll", label: "Exigir de todos os usuários" },
    ],
    numbers: [{ key: "twoFactorEmailCodeMinutes", label: "Validade do código por e-mail (minutos)" }],
  },
  {
    title: "Despesas e cadastros",
    description: "Recursos que começam desligados.",
    switches: [
      { key: "expenseApprovalEnabled", label: "Exigir aprovação das despesas (permissão “Aprovar Despesas”)" },
      { key: "cnpjLookupEnabled", label: "Preencher o cliente pelo CNPJ (consulta a BrasilAPI, envia só o número)" },
    ],
    numbers: [],
  },
  {
    title: "Gravação no TOTVS RM",
    description: "Chamadas SOAP que gravam, excluem ou executam processos no RM do cliente.",
    switches: [
      { key: "soapWriteRequiresPermission", label: "Exigir a permissão “Gravar e executar no RM” (além de Executar SOAP)" },
      { key: "soapConfirmWrites", label: "Pedir confirmação antes de gravar, excluir ou executar um processo" },
    ],
    numbers: [],
  },
  {
    title: "Limite de requisições (por minuto)",
    description: "Protege o sistema contra abuso. Valores baixos demais atrapalham o uso normal.",
    numbers: [
      { key: "rateLimitAnonymousPerMinute", label: "Sem login, por IP" },
      { key: "rateLimitUserPerMinute", label: "Usuário logado" },
      { key: "rateLimitRouteDataPerMinute", label: "Navegação do usuário logado" },
      { key: "rateLimitSharePerMinute", label: "Link compartilhado, por IP" },
    ],
  },
]

/** Select value of "no template". */
const NO_TEMPLATE = "none"

type Form = Record<string, string | boolean>

/** A saved text equal to the default is shown as written, so the admin can edit from it. */
const toForm = (settings: SecurityPolicy): Form =>
  Object.fromEntries(
    Object.entries(settings).map(([key, value]) => [key, typeof value === "boolean" ? value : String(value)])
  )

/** Where each box lives: top tabs and, where there is more than one box, subtabs. */
const LAYOUT: { value: string; label: string; boxes: { title: string; label?: string }[] }[] = [
  { value: "recovery", label: "Recuperação de conta", boxes: [{ title: "Esqueci minha senha" }] },
  { value: "accounts", label: "Contas", boxes: [{ title: "Tentativas de login", label: "Login" }, { title: "Senhas" }] },
  { value: "session", label: "Sessão", boxes: [{ title: "Sessões" }] },
  { value: "unused", label: "Contas sem uso e histórico", boxes: [{ title: "Contas sem uso e histórico" }] },
  { value: "notices", label: "Notificações", boxes: [{ title: "Avisos" }] },
  { value: "two-factor", label: "Verificação em duas etapas", boxes: [{ title: "Verificação em duas etapas" }] },
  { value: "limits", label: "Limite de requisições", boxes: [{ title: "Limite de requisições (por minuto)" }] },
  { value: "expenses", label: "Despesas", boxes: [{ title: "Despesas e cadastros" }] },
  { value: "rm", label: "TOTVS RM", boxes: [{ title: "Gravação no TOTVS RM" }] },
]

export function SecuritySettingsClient({
  general,
  initialSettings,
  deliveryProblems,
  templates,
}: {
  /** Boxes of the "Geral" tab, saved on their own (not part of this form). */
  general: Tab[]
  initialSettings: SecurityPolicy
  deliveryProblems: string[]
  templates: { id: string; name: string; event: string }[]
}) {
  const [saved, setSaved] = useState<Form>(() => toForm(initialSettings))
  const [form, setForm] = useState<Form>(saved)
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState("general")
  const dirty = Object.keys(saved).some((key) => saved[key] !== form[key])
  const { confirm } = useLeaveGuard(dirty, { onDiscard: () => setForm(saved) })

  const update = (key: string, value: string | boolean) => setForm((prev) => ({ ...prev, [key]: value }))

  async function save() {
    // The fields are spread over tabs, so the browser can't point at an empty one by itself.
    const empty = LAYOUT.flatMap((t) => t.boxes.map((box) => ({ tab: t.label, box: box.title })))
      .flatMap((place) => SECTIONS.find((x) => x.title === place.box)!.numbers.map((n) => ({ ...place, ...n })))
      .find((n) => String(form[n.key]).trim() === "")
    if (empty) return void toast.error(`Preencha “${empty.label}” na aba ${empty.tab}`)
    setLoading(true)
    const input = Object.fromEntries(
      Object.entries(form).map(([key, value]) => [key, key in SECURITY_NUMBER_FIELDS ? Number(value) : value])
    ) as unknown as SecurityPolicy
    try {
      const result = await saveSecuritySettings(input)
      if (result.success) {
        const next = toForm(result.settings)
        setSaved(next)
        setForm(next)
        toast.success("Configuração de segurança salva")
      } else {
        toast.error(result.error || "Erro ao salvar")
      }
    } catch {
      toast.error("Erro ao salvar")
    }
    setLoading(false)
  }

  /** Puts `{{name}}` where the cursor is in the field (or at its end). */
  function insertVariable(key: SecurityTextKey, name: string) {
    const field = document.getElementById(key) as HTMLInputElement | HTMLTextAreaElement | null
    const current = String(form[key])
    const start = field?.selectionStart ?? current.length
    const token = `{{${name}}}`
    const next = current.slice(0, start) + token + current.slice(field?.selectionEnd ?? start)
    if (next.length > SECURITY_TEXT_FIELDS[key].max) return void toast.error("O texto está no tamanho máximo")
    update(key, next)
    requestAnimationFrame(() => {
      field?.focus()
      field?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  function templatePicker(key: SecurityTemplateKey, label: string) {
    const items = [
      { value: NO_TEMPLATE, label: "Nenhum: usar o texto abaixo" },
      ...templates.filter((t) => t.event === SECURITY_TEMPLATE_FIELDS[key]).map((t) => ({ value: t.id, label: t.name })),
    ]
    return (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Select items={items} value={String(form[key]) || NO_TEMPLATE} onValueChange={(v) => update(key, !v || v === NO_TEMPLATE ? "" : v)}>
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
        <FieldDescription>
          Só aparecem modelos de e-mail ativos deste evento.{" "}
          <Link href="/integrations/message-templates" className="underline">
            Criar ou editar modelos
          </Link>
        </FieldDescription>
      </Field>
    )
  }

  function box(title: string) {
    const section = SECTIONS.find((x) => x.title === title)!
    return (
      <div className="space-y-4">
        {title === "Esqueci minha senha" && deliveryProblems.length > 0 && form.forgotPasswordEnabled === true && (
          <Alert variant="destructive">
            <TriangleAlert className="h-4 w-4" />
            <AlertTitle>O link de redefinição não vai chegar</AlertTitle>
            <AlertDescription>{deliveryProblems.join(" ")}</AlertDescription>
          </Alert>
        )}
    <Card>
      <CardHeader>
        <CardTitle>{section.title}</CardTitle>
        <CardDescription>{section.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {section.switches?.map(({ key, label }) => (
          <div key={key} className="flex items-center gap-2">
            <Switch id={key} checked={form[key] === true} onCheckedChange={(value) => update(key, value)} />
            <label htmlFor={key} className="text-sm">
              {label}
            </label>
          </div>
        ))}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {section.numbers.map(({ key, label, help }) => {
            const { min, max } = SECURITY_NUMBER_FIELDS[key]
            return (
              <Field key={key}>
                <FieldLabel htmlFor={key}>{label}</FieldLabel>
                <Input
                  id={key}
                  type="number"
                  required
                  min={min}
                  max={max}
                  value={String(form[key])}
                  onChange={(e) => update(key, e.target.value)}
                />
                <FieldDescription>
                  De {min} a {max}. {help}
                </FieldDescription>
              </Field>
            )
          })}
        </div>
        {section.texts?.map(({ key, label, help, rows, variables, template }) => {
          const replacedBy = key.startsWith("reset") ? "resetTemplateId" : "changedTemplateId"
          return (
            <Fragment key={key}>
              {template && templatePicker(template.key, template.label)}
              {!form[replacedBy] && (
                <Field>
                  <FieldLabel htmlFor={key}>{label}</FieldLabel>
                  {rows ? (
                    <Textarea
                      id={key}
                      rows={rows}
                      maxLength={SECURITY_TEXT_FIELDS[key].max}
                      value={String(form[key])}
                      onChange={(e) => update(key, e.target.value)}
                    />
                  ) : (
                    <Input id={key} maxLength={SECURITY_TEXT_FIELDS[key].max} value={String(form[key])} onChange={(e) => update(key, e.target.value)} />
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Adicionar variável:</span>
                    {variables.map((name) => (
                      <Button key={name} type="button" variant="outline" size="sm" className="font-mono" onClick={() => insertVariable(key, name)}>
                        {`{{${name}}}`}
                      </Button>
                    ))}
                  </div>
                  <FieldDescription>{help} Deixe vazio para usar o texto padrão.</FieldDescription>
                </Field>
              )}
            </Fragment>
          )
        })}
      </CardContent>
    </Card>
      </div>
    )
  }

  const sections: Tab[] = [
    { value: "general", label: "Geral", items: general },
    ...LAYOUT.map(({ value, label, boxes }) => ({
      value,
      label,
      items: boxes.map((b) => ({ value: b.title, label: b.label ?? b.title, content: box(b.title) })),
    })),
  ]

  return (
    <div className="space-y-4">
      {confirm}
      <SectionTabs sections={sections} value={tab} onValueChange={setTab} />
      {tab !== "general" && (
        <ActionBar>
          <Button type="button" onClick={() => void save()} disabled={loading || !dirty}>
            {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Salvar
          </Button>
        </ActionBar>
      )}
    </div>
  )
}
