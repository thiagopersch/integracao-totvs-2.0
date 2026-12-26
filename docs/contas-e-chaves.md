# Contas e chaves para parametrizar — passo a passo

O que criar fora do sistema e onde colar cada chave. Os detalhes de banco, deploy e telas internas estão em
[parametrizacao.md](parametrizacao.md). Nunca grave chaves no repositório nem as envie por e-mail ou conversa.

- **Na Vercel** = projeto `perschtech` → **Settings → Environment Variables** → ambiente Production. Depois de
  gravar, faça um novo deploy.
- **No sistema** = menu **Administração › Gerais**.

## Ordem sugerida

1. E-mail (item 3)
2. Redis (item 2)
3. TBCs e Rubeus (item 8)
4. Google Agenda e Sheets (itens 4 e 5)
5. IA, Sentry e WhatsApp, conforme a necessidade

## 1. O que já está na Vercel

Conferido em 25/12/2026 (só os nomes das variáveis, sem ler os valores): `DATABASE_URL`,
`DATABASE_URL_UNPOOLED`, `AUTH_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`,
`APP_TZ` e as do Vercel Blob. **Não precisa mexer.** Se ainda não fez, guarde a `CREDENTIALS_ENCRYPTION_KEY`
em um cofre de senhas: trocá-la obriga a digitar todas as senhas salvas de novo.

**Não estão lá:** Redis (`KV_REST_API_*`) e Sentry (`SENTRY_DSN`), itens 2 e 7.

## 2. Redis (Upstash) — recomendado

Faz o limite de tentativas de login valer para o sistema inteiro.

1. Na Vercel, abra o projeto → **Storage** → **Upstash** → **Redis**.
2. Crie o banco em uma região próxima de `cle1` (leste dos EUA) e conecte ao projeto, ambiente Production.
3. A integração grava as variáveis sozinha. Faça um novo deploy.
4. Confira: erre a senha várias vezes; o bloqueio deve continuar depois de recarregar.

## 3. E-mail (SMTP) — necessário

Sem ele não saem recuperação de senha, relatórios nem avisos.

1. Tenha uma caixa só para o sistema (ex.: `no-reply@suaempresa.com.br`).
2. No Google Workspace ou Gmail: ative a verificação em duas etapas nessa conta e gere uma **senha de app** em
   [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords). Servidor `smtp.gmail.com`,
   porta `587`. Em outro provedor, use os dados de SMTP dele.
3. No sistema, aba **E-mail (SMTP) › Servidor de e-mail**: preencha, marque **Envio de e-mail ativo** e salve. Para conferir, use **Esqueci minha senha** com um
   usuário de teste e veja se o e-mail chega.

## 4. Google Agenda — opcional

O passo a passo está na própria tela: aba **Google Agenda**. Você precisa de:

- uma conta do **Google Workspace** (Gmail comum não serve) e um **administrador** dele;
- um projeto no Google Cloud com um **cliente OAuth**, que gera o **Client ID** e o **Client secret**.

Depois cada pessoa conecta a própria conta em **Operação › Agenda**.

## 5. Google Sheets (planilhas automáticas) — opcional

1. Em [console.cloud.google.com](https://console.cloud.google.com), use o mesmo projeto e ative a
   **Google Sheets API**.
2. **IAM e administrador → Contas de serviço → Criar conta de serviço**.
3. Na conta criada, **Chaves → Adicionar chave → Criar nova → JSON**. O arquivo é baixado.
4. No sistema, aba **Google Sheets**: cole o conteúdo do JSON e salve. Depois apague o arquivo baixado.
5. Compartilhe cada planilha, como **Editor**, com o e-mail da conta de serviço mostrado na tela.

Se o Google bloquear a criação da chave, é uma política da organização
(`iam.disableServiceAccountKeyCreation`): o administrador precisa liberar para esse projeto.

## 6. Assistente de IA — opcional

Basta um provedor; cadastrar um segundo permite usá-lo quando o primeiro falhar.

| Provedor | Onde gerar a chave |
| --- | --- |
| Anthropic | [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys) |
| OpenAI | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) |
| Google Gemini | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |

A cobrança é por uso: configure um limite de gasto no provedor. No sistema, aba **Assistente IA**: cadastre,
teste e ative.

## 7. Sentry (avisos de erro) e WhatsApp — opcionais

O passo a passo dos dois está em [pendencias-contas-externas.md](pendencias-contas-externas.md). Em resumo:

- **Sentry:** criar um projeto Next.js em [sentry.io](https://sentry.io) e gravar o DSN na Vercel em `SENTRY_DSN`
  e `NEXT_PUBLIC_SENTRY_DSN`.
- **WhatsApp:** criar um app Business na Meta, gerar um token permanente, aprovar um modelo de mensagem e
  preencher o cartão **WhatsApp** na aba **E-mail (SMTP)**.

## 8. Credenciais que vêm dos clientes

| O quê | Quem fornece | Onde cadastrar |
| --- | --- | --- |
| URL, usuário e senha do TOTVS RM | TI do cliente (usuário só com o necessário) | **TOTVS RM › TBCs** |
| Conta do Rubeus | Administrador do Rubeus do cliente | Aba **Rubeus › Contas Rubeus** |
| Merchant Id e Merchant Key da Cielo | Portal da Cielo do cliente | Na própria tela da integração Cielo |

## 9. App no iPhone — quando for instalar

Para distribuir pelo TestFlight ou App Store é preciso uma conta
[Apple Developer](https://developer.apple.com/programs/), paga por ano. Com Apple ID gratuito, o app instalado
pelo Xcode expira em 7 dias.
