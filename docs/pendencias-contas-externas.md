# Itens que dependem de contas externas (S11 e G7)

Nada foi criado nem instalado. Siga quando quiser ativar.

## S11 — Redis (Upstash) na Vercel

Sem Redis, o limite de tentativas (login, esqueci a senha, chamadas à IA) vale por instância, não para o sistema todo.

1. Na Vercel, abra o projeto → **Storage** (Marketplace) → **Upstash** → **Redis**.
2. Crie o banco na mesma região das funções e conecte ao projeto, ambiente Production.
3. A integração grava `KV_REST_API_URL` e `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`). O código aceita os dois pares.
4. Faça um novo deploy.

Para conferir: erre a senha várias vezes seguidas e veja o bloqueio continuar depois de recarregar.

## G7 — Monitoramento de erros (Sentry)

O código já está pronto e fica desligado enquanto não houver DSN. Para ativar:

1. Crie a conta e um projeto **Next.js** em sentry.io e copie o DSN.
2. Na Vercel, grave `SENTRY_DSN` (servidor) e `NEXT_PUBLIC_SENTRY_DSN` (navegador), ambiente Production.
3. Faça um novo deploy (a variável do navegador só entra no build).
4. No Sentry, em **Settings → Security & Privacy**, deixe o _Data Scrubber_ ligado e ligue _Prevent Storing of IP Addresses_.

Vai para o Sentry só o erro e a pilha: sem requisição, usuário, cookies, variáveis ou histórico de ações, e a
mensagem passa por um filtro de senhas, tokens, e-mails, CPF e XML (`lib/monitoring/options.ts`).
São reportados os erros não tratados; falhas já tratadas pela aplicação continuam nos logs internos.

## WhatsApp (Meta Cloud API)

O código está pronto e desligado. Para ativar:

1. Em developers.facebook.com, crie um app do tipo **Business**, adicione o produto **WhatsApp** e registre o número.
2. Crie um **token permanente** (usuário do sistema no Gerenciador de Negócios, permissão `whatsapp_business_messaging`).
3. Crie e aprove um modelo de mensagem (categoria utilidade, idioma `pt_BR`) com uma variável no corpo,
   por exemplo: `Aviso da PerschTech: {{1}} Responda este número se tiver dúvidas.`
4. No sistema, em **Configurações › E-mail**, preencha o cartão **WhatsApp**, envie o teste e ative.
5. Crie/ative um modelo de WhatsApp em **Modelos de mensagem** para _Consumo de horas_ e/ou _Relatório de demandas_.

Como funciona: a mensagem sai depois que o e-mail do mesmo aviso é enviado. Se o e-mail falhar ou o SMTP estiver
desligado, nada é enviado por WhatsApp. Envie ao cliente somente com autorização dele (LGPD e regra da Meta).
