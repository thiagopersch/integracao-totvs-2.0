# Parametrização do sistema — passo a passo

Vale para a Vercel (onde o sistema está hoje) e para servidor próprio ou outra hospedagem com Node 24 e
PostgreSQL. Faça na ordem. Itens marcados como **opcional** ficam desligados sem a configuração, sem quebrar nada.

## 1. Banco de dados (obrigatório)

1. Crie um banco **PostgreSQL** (16 ou superior). Na Vercel, o usado é o Neon, ligado pelo Marketplace.
2. Guarde as duas URLs:
   - `DATABASE_URL`: a conexão normal (com pooler).
   - `DATABASE_URL_UNPOOLED`: a conexão direta (sem pooler), usada pelas migrações e pelas notificações em
     tempo real. A integração do Neon na Vercel já grava as duas.

## 2. Variáveis obrigatórias

| Variável | O que é | Como gerar |
| --- | --- | --- |
| `AUTH_SECRET` | Assina as sessões de login | `npx auth secret` |
| `CREDENTIALS_ENCRYPTION_KEY` | Criptografa senhas de TBC, SMTP e demais credenciais | `openssl rand -base64 32` |
| `NEXT_PUBLIC_APP_URL` | Endereço público do sistema (links de e-mail, Google) | Ex.: `https://app.suaempresa.com.br` |
| `APP_TZ` | Fuso do servidor | `UTC` |
| `CRON_SECRET` | Autoriza as tarefas agendadas (obrigatória na Vercel) | `openssl rand -base64 32` |

Guarde a `CREDENTIALS_ENCRYPTION_KEY` em um cofre. **Se ela for perdida ou trocada, todas as senhas salvas
precisam ser digitadas de novo.** Nunca grave essas variáveis no repositório.

Depois de mudar qualquer variável, faça um novo deploy (ou reinicie o servidor).

## 3. Publicar

### Vercel

1. Importe o repositório. O `vercel.json` já define o comando de build, a região (`cle1`) e as tarefas agendadas.
2. Grave as variáveis em **Settings → Environment Variables**, ambiente Production.
3. Faça o deploy. O build roda, nesta ordem: migrações do banco, sincronização das permissões e o build do Next.
4. As tarefas agendadas rodam a cada minuto em alguns casos; isso exige o plano **Pro**.

### Servidor próprio (Docker)

1. Copie `.env.example` para `.env` e preencha (inclua `DB_USER`, `DB_PASS`, `DB_NAME`).
2. Suba com `npm run start:prod`. O container aplica as migrações e liga os agendamentos sozinho
   (`RUN_INPROCESS_SCHEDULERS=true`).
3. Depois de uma atualização que cria permissões novas, rode `npm run sync:permissions` (a imagem de
   desenvolvimento ou a sua máquina apontando para o mesmo banco).

### Outra hospedagem (sem Docker)

1. `npm ci`
2. `npm run build` (já aplica as migrações e sincroniza as permissões)
3. `npm start`
4. Defina `RUN_INPROCESS_SCHEDULERS=true` se for um único servidor ligado o tempo todo. Se não for, agende
   chamadas para `/api/cron/<tarefa>` com o cabeçalho `Authorization: Bearer <CRON_SECRET>`, nos horários do
   `vercel.json`.
5. Para o "Teste automatizado de ficha", instale um Chromium e aponte `PLAYWRIGHT_CHROMIUM_PATH`.

## 4. Primeiro acesso (somente banco vazio)

1. Rode `npm run prisma:seed` **uma única vez, em um banco novo e vazio**.

   > ⚠️ O seed **apaga todos os dados** antes de criar os iniciais. Nunca rode em um banco que já está em uso.

2. Ele cria `admin@totvs.com.br` e imprime a senha inicial (ou usa a variável `SEED_PASSWORD`).
3. Entre, troque a senha, altere o e-mail do administrador e desative os usuários de exemplo que não for usar.

## 5. Serviços opcionais

O passo a passo de cada conta e chave está em [contas-e-chaves.md](contas-e-chaves.md).

| Serviço | Variáveis | Sem ele |
| --- | --- | --- |
| Redis (Upstash) | `UPSTASH_REDIS_REST_URL` e `_TOKEN` (ou `KV_REST_API_URL` e `_TOKEN`) | Limite de tentativas e cache valem por instância |
| Arquivos (Vercel Blob) | `BLOB_READ_WRITE_TOKEN`, `BLOB_STORE_ID` | Não é possível enviar logos e imagens |
| Fila (Upstash QStash) | `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | Tarefas rodam no próprio processo |
| Sentry | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Sem monitoramento de erros |

O passo a passo do Redis, Sentry e WhatsApp está em [pendencias-contas-externas.md](pendencias-contas-externas.md).

## 6. Parametrização dentro do sistema

Menu **Administração › Gerais** (tela "Configurações"). Cada aba aparece conforme a permissão do usuário.

### 6.1 E-mail (SMTP)

1. Aba **E-mail (SMTP) › Servidor de e-mail**: informe servidor, porta, usuário, senha e remetente, e salve. Não há botão de teste: confira pelo "Esqueci minha senha".
2. **Tempo limite**: ajuste só se o seu provedor for lento.
3. **WhatsApp** (opcional): preencha, envie o teste e ative.

Sem SMTP não saem recuperação de senha, relatórios nem avisos por e-mail.

### 6.2 Segurança

As regras valem **para a organização** de quem salva. Uma organização que ainda não salvou nada continua com
a regra geral que já existia (ou com os valores padrão).

| Sub-aba | O que definir |
| --- | --- |
| Geral | Tela de login, situação dos serviços e tarefas periódicas |
| Recuperação de conta | Liga o "Esqueci minha senha" e a validade do link |
| Contas | Tentativas de login e regras de senha |
| Sessão | Duração e inatividade das sessões |
| Contas sem uso e histórico | Quando desativar contas e por quanto tempo guardar o histórico |
| Notificações | Antecedência dos avisos |
| Verificação em duas etapas | Quem é obrigado a usar |
| Limite de requisições | Chamadas permitidas por minuto |
| Despesas | Aprovação de despesas e cadastros |
| TOTVS RM | Quem pode gravar no RM |

Clique em **Salvar** ao final. Outras instâncias do servidor adotam o novo valor em até 30 segundos.
Para o "Esqueci minha senha" funcionar, o SMTP precisa estar configurado.

### 6.3 Integrações (mesma tela)

- **TOTVS RM**: tempo limite e novas tentativas das chamadas SOAP.
- **Rubeus**: conexão, rotina de erros e **Contas Rubeus**. Nas ferramentas, com uma única conta salva ela já
  vem selecionada; com mais de uma, escolha a conta ou **(Login manual)**.
- **Cielo**, **TPI TOTVS**, **Google Sheets**, **Armazenamento**, **Google Agenda**, **Assistente IA**:
  preencha apenas os que for usar. O Google Sheets precisa da conta de serviço, e cada planilha deve ser
  compartilhada com o e-mail dela como Editor. O Google Agenda precisa de um cliente OAuth com o
  redirecionamento baseado em `NEXT_PUBLIC_APP_URL`.
- **Textos legais**: revise os textos exibidos aos usuários.

### 6.4 Acesso

1. **Administração › Papéis e permissões**: revise cada papel. As permissões em vermelho são sensíveis; passe o
   mouse sobre elas para ver o que liberam.
2. **Administração › Usuários**: crie os usuários, atribua o papel e **libere os clientes**. Quem não é
   administrador só enxerga clientes liberados.

### 6.5 Cadastros iniciais

1. **Cadastros**: clientes (e filiais), analistas, solicitantes, setores, tipos de demanda e tags.
2. Contratos de cada cliente (usados no consumo de horas).
3. **TOTVS RM › TBCs**: um por ambiente do cliente; use o teste de conexão.
4. **TOTVS RM**: filtros de backup de sentenças e seus horários.

### 6.6 Automações

1. **Integrações › Templates de mensagem**: ajuste os modelos.
2. **Integrações › Envio de relatórios** e **Planilhas Google**: crie as regras.
3. **Integrações › Webhooks**: avisos no Teams ou Slack.
4. **Rubeus › Monitor de fichas**: endereços das fichas a vigiar.

## 7. Conferência final

1. **Administração › Gerais › Segurança › Geral › Serviços**: todos sem erro.
2. **Tarefas periódicas** (mesma sub-aba): depois de alguns minutos, devem mostrar execução recente.
3. Faça um "Esqueci minha senha" com um usuário de teste e confira se o e-mail chega.
4. Entre com um usuário que não é administrador e confira se ele vê apenas os clientes liberados.

## 8. Esta atualização

- Há uma migração nova (`20261224400000_security_settings_per_organization`). Ela só acrescenta uma coluna e é
  aplicada automaticamente no build. Nada precisa ser refeito: a configuração de segurança que já existia
  continua valendo até a organização salvar a sua.
