/** Texts Google (and the login screen) link to: they always exist and keep their address. */
export const PINNED_SLUGS = ["privacidade", "termos"] as const

export const isPinnedSlug = (slug: string): boolean => (PINNED_SLUGS as readonly string[]).includes(slug)

export const publicLegalPath = (slug: string) => (isPinnedSlug(slug) ? `/${slug}` : `/legal/${slug}`)

export type LegalText = { slug: string; title: string; content: string; updatedAt: Date }

const DEFAULTS_DATE = new Date("2026-12-08T12:00:00-03:00")

const PRIVACY = `O PerschTech (Integração TOTVS RM) é um painel de uso restrito, acessado por pessoas cadastradas por uma organização. Esta política explica quais dados o sistema trata e para quê, nos termos da Lei Geral de Proteção de Dados (Lei nº 13.709/2018).

## Dados tratados

- Cadastro: nome, e-mail, senha (armazenada somente como hash) e, se informado, avatar.
- Dados inseridos pela organização no uso do sistema, como clientes, contatos, demandas e configurações de integração.
- Registros de acesso e de auditoria, para segurança e rastreabilidade.
- Cookies necessários para manter a sessão, preferências de uso e métricas técnicas de desempenho das páginas.

## Google Agenda

A conexão é opcional e feita por cada usuário com a própria conta Google. Com a sua autorização, o sistema:

- identifica a conta conectada (e-mail e identificador do Google);
- lê a lista das suas agendas e consulta, cria, altera, exclui e responde eventos que a sua conta já pode acessar;
- consulta horários ocupados de outras pessoas, quando a sua conta tem acesso a eles;
- pesquisa pessoas no diretório da sua organização para sugerir convidados.

O que fica armazenado:

- o e-mail e o identificador da conta conectada, as permissões concedidas e o token de acesso contínuo, este criptografado;
- quando você liga uma reunião a um cliente, apenas os identificadores do evento e da agenda e o vínculo com o cliente.

Título, horário, descrição, convidados e demais conteúdos dos eventos não são gravados no banco de dados do sistema: são buscados no Google no momento do uso. Os dados do Google não são vendidos, não são usados para publicidade nem para treinar modelos de inteligência artificial.

O uso e a transferência de informações recebidas das APIs do Google seguem a [Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy), inclusive os requisitos de uso limitado.

## Compartilhamento

Os dados são tratados por fornecedores necessários ao funcionamento do sistema (hospedagem, banco de dados, filas e envio de e-mail) e pelas integrações que a própria organização configurar. Também podem ser fornecidos quando a lei exigir.

## Retenção, exclusão e segurança

Você pode desconectar o Google Agenda a qualquer momento na página Perfil: o sistema solicita a revogação ao Google e apaga a conexão armazenada. O acesso também pode ser removido em [sua Conta Google](https://myaccount.google.com/connections). Os demais dados são mantidos enquanto necessários ao uso pela organização ou ao cumprimento de obrigações legais. O acesso é controlado por permissões, o tráfego é criptografado e segredos de integração são armazenados criptografados.

## Seus direitos e contato

Você pode pedir confirmação do tratamento, acesso, correção, portabilidade ou exclusão dos seus dados. Fale com o administrador do sistema na sua organização ou com o e-mail de suporte exibido na tela de autorização do Google.
`

const TERMS = `## O serviço

O PerschTech (Integração TOTVS RM) é um painel administrativo para integrações com o TOTVS RM e apoio à operação, incluindo demandas, projetos, cadastros e integração opcional com o Google Agenda. Ao usar o sistema, você concorda com estes termos.

## Acesso

- O acesso é restrito a pessoas cadastradas por uma organização.
- A conta é pessoal: guarde sua senha e não a compartilhe.
- O acesso pode ser suspenso ou encerrado em caso de uso indevido ou fim do vínculo com a organização.

## Uso permitido

Use o sistema apenas para as atividades da organização e dentro da lei. Não é permitido tentar acessar dados sem autorização, comprometer a segurança ou sobrecarregar o serviço.

## Integrações de terceiros

Serviços como Google e TOTVS têm termos próprios. Ações feitas pelo sistema neles, como criar ou excluir um evento e avisar convidados, são realizadas em seu nome. O funcionamento depende da disponibilidade e das regras desses serviços, inclusive das políticas do administrador da sua conta.

## Disponibilidade e responsabilidade

O sistema é fornecido no estado em que se encontra, sem garantia de funcionamento ininterrupto. Na medida permitida pela lei, não há responsabilidade por danos indiretos decorrentes do uso ou da indisponibilidade.

## Privacidade, alterações e lei aplicável

O tratamento de dados está descrito na [Política de Privacidade](/privacidade). Estes termos podem ser atualizados, com a data indicada no topo. Aplicam-se as leis brasileiras.
`

export const LEGAL_DEFAULTS: Record<(typeof PINNED_SLUGS)[number], LegalText> = {
  privacidade: { slug: "privacidade", title: "Política de Privacidade", content: PRIVACY, updatedAt: DEFAULTS_DATE },
  termos: { slug: "termos", title: "Termos de Serviço", content: TERMS, updatedAt: DEFAULTS_DATE },
}

/** What the public page shows: the saved text, else the default of a pinned address, else nothing. */
export function resolveLegalText(slug: string, saved: LegalText | null): LegalText | null {
  return saved ?? (isPinnedSlug(slug) ? LEGAL_DEFAULTS[slug as (typeof PINNED_SLUGS)[number]] : null)
}
