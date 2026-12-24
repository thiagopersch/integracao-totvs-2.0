# Melhorias e novas funcionalidades (dezembro/2026)

Análise feita pela leitura do código (rotas, páginas, componentes, serviços, banco e a auditoria de outubro).
Nada foi alterado na aplicação. Não abri o sistema no navegador, então os itens de design vêm do código, não de teste visual.
Telas muito grandes foram avaliadas pela estrutura e pelos rótulos, não linha a linha.

**Legenda.** Prioridade: **Alta** (risco ou dor diária), **Média** (ganho claro), **Baixa** (conforto).
Esforço: **P** (pequeno), **M** (médio), **G** (grande).

---

## 1. Esqueci minha senha (pedido por você)

**Hoje:** só o administrador redefine a senha (Usuários › Redefinir senha), gerando uma senha temporária.
O `proxy.ts` já libera `/forgot-password` como rota pública, mas a página não existe.

### Fluxo proposto

1. **Login** (`app/(auth)/login/page.tsx`): link "Esqueci minha senha" abaixo do campo de senha.
2. **`/forgot-password`** (nova): o usuário digita o e-mail. A resposta é sempre a mesma, exista ou não a conta:
   "Se houver uma conta com este e-mail, enviamos um link".
3. **E-mail** com o link, enviado direto pelo SMTP da organização. Ele não pode depender da opção
   "receber notificações por e-mail" do perfil, que é opcional.
4. **`/forgot-password/[token]`** (nova): nova senha e confirmação, com o mesmo medidor de força de `/reset-password`.
5. Ao concluir: sessões abertas são encerradas, o usuário recebe o aviso "sua senha foi alterada" e o evento vai para a Auditoria.

### Regras de segurança

- Token aleatório de 32 bytes; o banco guarda só o **hash** dele.
- Uso único. Pedir um novo link invalida o anterior.
- Usuário inativo ou excluído não recebe link.
- O endereço do link vem de `NEXT_PUBLIC_APP_URL`, nunca do cabeçalho da requisição.
- Página do link sem cache e sem `Referer`, como já é feito nos links de compartilhamento.
- O link não vai para nenhum log (o `EmailLog` grava destinatário e assunto, não o conteúdo).
- O envio acontece depois da resposta, para o tempo de resposta não revelar quais e-mails existem.
- Migração apenas aditiva (tabela nova e colunas novas), sem resetar o banco.

### Configuração em Configurações › Segurança

| Parâmetro | Padrão sugerido |
|---|---|
| Permitir "Esqueci minha senha" | Ligado |
| Validade do link (minutos) | 5 |
| Intervalo mínimo entre pedidos (segundos) | 60 |
| Máximo de pedidos por e-mail, por hora | 3 |
| Máximo de pedidos por IP, por hora | 10 |
| Avisar por e-mail quando a senha mudar | Ligado |
| Desconectar o Google Agenda ao redefinir | Desligado |

Como já acontece na aba hoje, o código continua tendo o valor padrão (usado antes de o admin salvar) e os limites
mínimo e máximo, para ninguém se trancar para fora. O valor em uso é o que o admin salvar.

**Também necessário:**
- Dois modelos novos em Modelos de mensagem: "Redefinição de senha" e "Senha alterada".
- Aviso na aba Segurança quando o SMTP não estiver configurado (sem ele o e-mail é apenas ignorado).
- O mesmo link "Esqueci minha senha" no app (`mobile/src/app/login.tsx`).
- Com validade de 5 minutos, um SMTP lento pode consumir boa parte do prazo. O admin ajusta se precisar.

**Utilidade:** o usuário se resolve sozinho, a qualquer hora, sem o admin copiar e repassar senha temporária.
**Prioridade:** Alta. **Esforço:** M.

---

## 2. Segurança

| # | Onde | Melhoria | Utilidade no dia a dia | Prio. | Esf. |
|---|---|---|---|---|---|
| S1 | Construtor SOAP · `api/soap/execute` · `config/permissions.ts` | O perfil **Usuário** tem `soap:execute` por padrão, e a rota confere só essa permissão. Criar permissão separada para gravar, excluir e executar processo, e pedir confirmação mostrando TBC, coligada e dataserver | Evita alterar ou apagar dado no RM de um cliente por engano | Alta | M |
| S2 | Configurações › Segurança | Levar para a tela o que hoje está fixo no código: duração da sessão (7 dias), token do app (30 dias), tentativas de login por IP, limite de troca de senha, limites de requisição, bloqueio de PIN do link (15 min) | Ajustar a política sem novo deploy | Alta | M |
| S3 | Login · `auth.ts` | Quando a conta é bloqueada por tentativas, a tela pode mostrar "Credenciais inválidas". Mostrar "Muitas tentativas, tente em X minutos" | O usuário para de insistir e não abre chamado achando que a senha está errada | Alta | P |
| S4 | Perfil e Configurações › Segurança | Verificação em duas etapas (app autenticador ou código por e-mail), obrigatória por perfil, conforme o admin definir | A aplicação guarda acesso a vários RMs; senha vazada deixa de bastar | Média | G |
| S5 | Perfil | "Minhas sessões" com dispositivo, último acesso e "encerrar todas" | Resposta rápida a notebook perdido | Média | M |
| S6 | Usuários (`users-table`) | Coluna "Último acesso" e inativação automática após N dias (N definido pelo admin) | Limpa contas abandonadas | Média | P |
| S7 | Segurança | Política de senha configurável: complexidade, histórico (não repetir as últimas N) e expiração | Atende exigência de TI dos clientes | Média | M |
| S8 | `package.json` | `xlsx` 0.18.5 tem falhas conhecidas e lê arquivos enviados (pendente desde a auditoria de outubro) | Fecha uma porta na importação de planilhas | Alta | P |
| S9 | `Dockerfile` e CI | Atualizar o Node 20, que já saiu de suporte | Correções de segurança e deploy sem surpresa | Média | P |
| S10 | `prisma/seed.ts` e README | Senha padrão `admin123` publicada no README, sem troca obrigatória | Evita instalação nova exposta | Média | P |
| S11 | Infra | Pela minha nota de 24/12, o Redis (Upstash) não está configurado em produção; sem ele o limite de tentativas vale por instância. Confirmar na Vercel | Faz o bloqueio valer de verdade, inclusive no "esqueci a senha" | Alta | P |

---

## 3. Geral (vale para todas as telas)

| # | Componente | Melhoria | Utilidade no dia a dia | Prio. | Esf. |
|---|---|---|---|---|---|
| G1 | `dashboard-shell` | **Busca global (Ctrl/Cmd + K):** páginas, clientes, demandas, projetos, sentenças, fontes de dados | Chegar em qualquer coisa sem navegar pelo menu. Já existe `hooks/use-keyboard-shortcuts.ts`, sem uso | Alta | M |
| G2 | `data-table` | **Filtros salvos** ("Minhas demandas do mês"), com um padrão por usuário | Não remontar o mesmo filtro todo dia | Alta | M |
| G3 | `data-table` | Exportar para Excel em todas as listagens (hoje há só em algumas, como Demandas) | Entregar dados sem copiar à mão | Média | M |
| G4 | `data-table` | Salvar por usuário as colunas visíveis, a ordem e o tamanho da página | Tela do jeito de cada um | Média | P |
| G5 | `dashboard-sidebar` | Favoritos e "recentes" no topo do menu | O menu tem muitas rotas; o uso diário é de poucas | Média | P |
| G6 | Cabeçalho das páginas | Trilha de navegação (Clientes › Nome › Logs) | Voltar um nível sem perder o contexto | Baixa | P |
| G7 | App inteiro | Monitoramento de erros em produção (Sentry ou similar) | Saber do erro antes de o usuário reclamar | Média | P |
| G8 | Logs (SOAP, auditoria, e-mail, API) e notificações | Política de retenção configurável; não encontrei limpeza dessas tabelas, e o log SOAP guarda o XML inteiro | Banco menor, mais rápido e mais barato, e ajuda na LGPD | Alta | M |
| G9 | Ajuda | Ajuda por página e passo a passo de primeiro acesso | Usuário novo aprende sozinho | Baixa | M |
| G10 | App inteiro | Revisão de acessibilidade (teclado, contraste, leitor de tela) | Uso sem mouse e melhor leitura | Baixa | M |

---

## 4. Por página

### Dashboard (`/dashboard`)

| # | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|
| D1 | Bloco **"Precisa de atenção"**: contratos perto do limite ou do fim, backups com falha, tarefas vencidas, TBC sem conexão | Abrir o sistema e saber o que fazer primeiro | Alta | M |
| D2 | Escolher e reordenar cartões e gráficos por usuário | Cada perfil vê o que usa | Média | M |
| D3 | Clicar no gráfico e abrir a lista já filtrada | Do número para o detalhe em um clique | Média | M |
| D4 | Comparação com o período anterior nos cartões | Saber se melhorou ou piorou | Baixa | P |

### Operação

| # | Página · componente | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|---|
| O1 | Demandas · `demand-form-dialog` | **Comentários e anexos.** O banco já tem as tabelas, mas não encontrei tela | Guardar print, arquivo e conversa junto da demanda | Alta | M |
| O2 | Demandas · cabeçalho | **Cronômetro** (iniciar/parar) que preenche início, fim e duração | Apontamento fiel, sem lembrar horário no fim do dia | Alta | M |
| O3 | Demandas | Visão em quadro (Kanban) e calendário, reaproveitando os componentes de Projetos | Acompanhar status visualmente | Média | M |
| O4 | Demandas | Modelos de demanda pré-preenchidos | Lançar atividades repetitivas em segundos | Média | P |
| O5 | Demandas | Aviso no formulário quando o lançamento passar do saldo de horas do contrato | Decidir antes de estourar | Alta | P |
| O6 | Contratos · `contract-table` | **Alerta de vencimento** (dias definidos pelo admin); hoje há alerta só de consumo | Renovar antes de o contrato vencer | Alta | M |
| O7 | Contratos | Histórico de reajustes e renovação em um clique | Manter o passado sem recadastrar | Média | M |
| O8 | Contratos | **Fechamento mensal:** horas, excedentes e valor por cliente, com PDF para aprovação | Faturar sem montar planilha | Alta | G |
| O9 | Despesas · `expense-table` | Anexar comprovante e marcar como reembolsável | Prestação de contas em um só lugar | Média | M |
| O10 | Despesas | Despesas recorrentes e aprovação | Não relançar todo mês | Baixa | M |
| O11 | Agenda | Transformar reunião realizada em demanda, com horário e cliente preenchidos | Acaba o lançamento em dobro | Alta | M |

### Projetos

| # | Página | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|---|
| P1 | Área do projeto | Modelos de projeto (implantação RM, matrícula online etc.) com etapas e tarefas | Abrir projeto novo já planejado | Média | M |
| P2 | Tarefas (`task-sheet`) | Anexos e menção a colega (@) nos comentários | Decisões registradas na tarefa | Média | M |
| P3 | Gestão de Projetos | Carga por analista nas próximas semanas | Distribuir trabalho sem sobrecarregar | Média | M |
| P4 | Gestão de Projetos | Relatório de status para o cliente (PDF ou link) | Menos trabalho na reunião semanal | Média | M |
| P5 | Mapeador | Histórico de versões com restaurar | Desfazer alteração em mapeamento longo | Média | M |

### Cadastros

| # | Página | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|---|
| C1 | Cliente · painel | Aba de **Contatos** com papéis (financeiro, TI, secretaria) | Saber quem acionar | Média | M |
| C2 | Cliente · painel | Aba de **Documentos** (contratos, atas, instruções de acesso sem senha) | Tudo do cliente em um lugar | Média | M |
| C3 | Cliente · formulário | Preencher razão social e endereço pelo CNPJ | Menos digitação e erro | Baixa | P |
| C4 | Portal do cliente (link compartilhado) | O cliente **abrir solicitações**, comentar e aprovar horas | Tira pedidos do WhatsApp e deixa registro | Alta | G |
| C5 | Analistas | Metas de horas e ocupação por mês | Gestão da equipe | Baixa | M |

### TOTVS RM

| # | Página | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|---|
| T1 | TBCs | **Monitor de saúde:** testar conexões de tempos em tempos, com histórico e alerta | Saber que o RM do cliente caiu antes dele | Alta | M |
| T2 | Backups · histórico de sentença | **Comparar versões** lado a lado | Ver o que mudou e quem mudou antes de restaurar | Alta | M |
| T3 | Sentenças padrões | Publicar uma sentença em vários TBCs, com prévia da diferença e confirmação | Manter clientes padronizados | Média | G |
| T4 | Construtor SOAP | Dividir a tela (1.800 linhas em um arquivo) e guiar em passos: destino, método, parâmetros, resposta | Mais fácil para quem usa pouco e para manter | Média | M |
| T5 | Construtor SOAP | Exportar a resposta para Excel e gerar cURL ou coleção Postman, sem a senha | Compartilhar um teste com o suporte | Baixa | P |
| T6 | Relatórios | Agendar geração e envio por e-mail | Relatório do cliente chega sozinho | Média | M |
| T7 | Dicionário e Relacionamentos | Diagrama das ligações entre tabelas | Montar SQL mais rápido | Média | M |
| T8 | Sentenças / Base de conhecimento | Gerar SQL a partir de pergunta em português, usando o dicionário (só leitura) | Menos tempo montando consulta | Média | G |

### Rubeus

| # | Página | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|---|
| R1 | Análise de logs / Rotina | Painel de erros por cliente com tendência, responsável e status | Acompanhar a correção até o fim | Alta | M |
| R2 | Análise de logs | **Explicar o erro com IA** e sugerir correção, guardando a solução por tipo de erro | A próxima ocorrência já vem com a resposta. Exige retirar dados pessoais antes de enviar | Alta | M |
| R3 | Grupos de erro | Criar demanda a partir do erro | Do problema à tarefa em um clique | Média | P |
| R4 | Testes de ficha | Teste agendado, sem concluir inscrição, com alerta quando a ficha quebrar | Descobrir antes do candidato | Alta | M |
| R5 | Busca de campos, Documentação, Comparação | Fluxo comum: cliente, conexão e processo, lembrando a última escolha | Menos cliques repetidos | Média | M |

### Integrações e comunicação

| # | Página | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|---|
| I1 | Modelos de mensagem | **Envio por WhatsApp.** Há modelos de WhatsApp no código, sem envio | Aviso onde o cliente lê | Média | G |
| I2 | Envio de relatórios | Prévia do e-mail e envio de teste para mim | Conferir antes de ir ao cliente | Média | P |
| I3 | Notificações | Preferências por tipo de evento e resumo diário (hoje o e-mail é só liga ou desliga) | Menos ruído | Média | M |
| I4 | Nova: Webhooks de saída | Avisar Teams ou Slack quando algo falhar | A equipe fica sabendo no canal que já usa | Baixa | M |
| I5 | TPI, TPC, Cielo | Histórico de testes com repetir, sem guardar senha nem cartão | Não redigitar o mesmo teste | Baixa | M |

### Perfil e administração

| # | Página | Melhoria | Utilidade | Prio. | Esf. |
|---|---|---|---|---|---|
| A1 | Perfil · `profile-form` | **Enviar a foto** em vez de informar URL | Muito mais simples | Média | P |
| A2 | Perfil | Escolher a página inicial | Começar onde se trabalha | Baixa | P |
| A3 | Papéis | Comparar papéis e "ver como este usuário" (somente leitura) | Conferir permissão sem pedir print | Média | M |
| A4 | Configurações | Tela de saúde: SMTP, Blob, Redis, crons e última execução | Ver na hora o que está parado | Alta | M |
| A5 | Login | Identidade visual (logo, nome e cor) definida pelo admin | A tela ganha a cara da empresa | Baixa | M |
| A6 | Auditoria | Exportação e anonimização de dados pessoais de um titular | Atender pedido LGPD | Média | M |

---

## 5. Ordem sugerida

1. **Rápidos e importantes:** S3, S8, S11, O5.
2. **Seu pedido:** Esqueci minha senha (seção 1), junto com S2, porque mexem na mesma aba.
3. **Proteção do RM:** S1 e T1.
4. **Ganho diário:** G1, G2, D1, O1, O2, O11.
5. **Negócio:** O6, O8, C4, R2.
