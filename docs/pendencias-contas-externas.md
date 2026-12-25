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

O código ainda não tem Sentry. Para ativar:

1. Crie a conta e um projeto **Next.js** em sentry.io e copie o DSN.
2. Peça a integração: instalar `@sentry/nextjs`, desligada quando não houver DSN.
3. Na Vercel, grave `SENTRY_DSN` e `NEXT_PUBLIC_SENTRY_DSN`.
4. Antes de ligar, desative o envio de dados pessoais e do corpo das requisições (LGPD), porque o sistema trafega senhas de TBC e dados de alunos.
