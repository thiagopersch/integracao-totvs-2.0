"use client"

import type { ReactNode } from "react"
import { Copy } from "lucide-react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { toast } from "@/lib/toast"
import { REQUESTED_SCOPES } from "@/lib/google-calendar/scopes"

function copy(text: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success("Copiado"),
    () => toast.error("Não foi possível copiar")
  )
}

function CopyValue({ value, label }: { value: string; label: string }) {
  return (
    <div className="mt-1 flex items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded bg-muted p-2 text-xs">{value}</code>
      <Button type="button" variant="outline" size="icon" aria-label={label} onClick={() => copy(value)}>
        <Copy className="h-4 w-4" />
      </Button>
    </div>
  )
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-primary underline">
      {children}
    </a>
  )
}

function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-2 pl-4 text-muted-foreground [&_strong]:text-foreground">{children}</ol>
}

/** Step by step to create the OAuth client the form asks for. */
export function GoogleAgendaSetupGuide({ redirectUri }: { redirectUri: string }) {
  const sections: { value: string; title: string; body: ReactNode }[] = [
    {
      value: "project",
      title: "1. Criar o projeto e ativar as APIs",
      body: (
        <Steps>
          <li>
            Entre em <ExternalLink href="https://console.cloud.google.com">console.cloud.google.com</ExternalLink> com
            uma conta do <strong>Google Workspace</strong> da empresa. Conta @gmail.com não serve.
          </li>
          <li>
            No seletor de projetos, clique em <strong>Novo projeto</strong>, dê um nome (ex.: Agenda) e escolha a{" "}
            <strong>organização</strong> da empresa.
          </li>
          <li>
            Em <strong>APIs e serviços › Biblioteca</strong>, ative a <strong>Google Calendar API</strong> e a{" "}
            <strong>People API</strong>.
          </li>
        </Steps>
      ),
    },
    {
      value: "consent",
      title: "2. Configurar a tela de consentimento",
      body: (
        <Steps>
          <li>
            Abra <strong>Google Auth Platform</strong> (ou APIs e serviços › Tela de consentimento OAuth) e clique em{" "}
            <strong>Começar</strong>.
          </li>
          <li>Informe o nome do aplicativo e o e-mail de suporte.</li>
          <li>
            Em <strong>Público-alvo</strong>, escolha <strong>Interno</strong>. Assim não é preciso passar pela
            verificação do Google.
          </li>
          <li>
            Em <strong>Acesso a dados</strong>, adicione os escopos:
            <CopyValue value={REQUESTED_SCOPES.join(", ")} label="Copiar escopos" />
          </li>
        </Steps>
      ),
    },
    {
      value: "client",
      title: "3. Criar o cliente OAuth",
      body: (
        <Steps>
          <li>
            Em <strong>Clientes</strong> (ou Credenciais), clique em <strong>Criar cliente</strong> e escolha o tipo{" "}
            <strong>Aplicativo da Web</strong>.
          </li>
          <li>
            Em <strong>URIs de redirecionamento autorizados</strong>, cole exatamente:
            {redirectUri ? (
              <CopyValue value={redirectUri} label="Copiar URL" />
            ) : (
              <p className="text-destructive">Defina NEXT_PUBLIC_APP_URL no ambiente e publique de novo.</p>
            )}
          </li>
          <li>
            Clique em <strong>Criar</strong> e copie o <strong>Client ID</strong> e o <strong>Client secret</strong> na
            hora: o segredo pode não ser exibido de novo.
          </li>
        </Steps>
      ),
    },
    {
      value: "admin",
      title: "4. Liberar o app no Admin console",
      body: (
        <Steps>
          <li>
            Com um <strong>administrador do Workspace</strong>, em{" "}
            <ExternalLink href="https://admin.google.com">admin.google.com</ExternalLink>, vá em{" "}
            <strong>Segurança › Acesso e controle de dados › Controles de API</strong>.
          </li>
          <li>
            Em <strong>Gerenciar o acesso de apps de terceiros</strong>, adicione o app pelo <strong>Client ID</strong>{" "}
            e marque como <strong>Confiável</strong>.
          </li>
          <li>
            Em <strong>Diretório › Configurações do diretório › Configurações de compartilhamento</strong>, ative o
            compartilhamento de contatos. É o que permite sugerir os colegas como convidados.
          </li>
        </Steps>
      ),
    },
    {
      value: "finish",
      title: "5. Salvar aqui e testar",
      body: (
        <Steps>
          <li>
            Preencha o <strong>Client ID</strong>, o <strong>Client secret</strong> e os{" "}
            <strong>domínios permitidos</strong> (o que vem depois do @), marque <strong>Integração ativa</strong> e
            salve.
          </li>
          <li>
            Cada pessoa abre <strong>Operação › Agenda</strong>, clica em <strong>Conectar Google Agenda</strong> e
            marca todas as permissões.
          </li>
          <li>Crie um evento de teste e confira se ele aparece no Google Agenda.</li>
        </Steps>
      ),
    },
    {
      value: "errors",
      title: "Se der erro ao conectar",
      body: (
        <ul className="list-disc space-y-2 pl-4 text-muted-foreground [&_strong]:text-foreground">
          <li>
            <strong>redirect_uri_mismatch:</strong> a URL do passo 3 foi cadastrada diferente (confira https, domínio e
            barra no final).
          </li>
          <li>
            <strong>Domínio não permitido:</strong> a conta escolhida não é de um dos domínios salvos aqui.
          </li>
          <li>
            <strong>Acesso bloqueado:</strong> falta marcar o app como Confiável no passo 4.
          </li>
          <li>
            <strong>Marque todas as permissões:</strong> a pessoa desmarcou alguma permissão de agenda na tela do
            Google.
          </li>
        </ul>
      ),
    },
  ]

  return (
    <Card>
      <CardContent className="space-y-3 pt-6 text-sm">
        <h2 className="font-semibold">Passo a passo da configuração</h2>
        <Accordion defaultValue={["project"]}>
          {sections.map((section) => (
            <AccordionItem key={section.value} value={section.value}>
              <AccordionTrigger>{section.title}</AccordionTrigger>
              <AccordionContent>{section.body}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </CardContent>
    </Card>
  )
}
