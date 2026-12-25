/** Permissions that can destroy data, expose secrets or raise someone's access, and why. Client-safe. */

const BY_KEY: Record<string, string> = {
  "users:create": "Quem tiver isto cria logins novos e escolhe o que eles acessam.",
  "users:update": "Quem tiver isto altera o acesso de outras pessoas e redefine senhas.",
  "roles:create": "Quem tiver isto cria papéis e define o que cada um pode fazer.",
  "roles:update": "Quem tiver isto muda o que todos os usuários de um papel podem fazer.",
  "security_settings:manage": "Quem tiver isto muda as regras de senha, login e sessão da organização.",
  "privacy:manage": "Quem tiver isto exporta e anonimiza dados pessoais; a anonimização não volta.",
  "soap:execute": "Quem tiver isto chama o TOTVS RM dos clientes, inclusive para gravar e excluir.",
  "soap:write": "Quem tiver isto grava, exclui e executa processos no TOTVS RM dos clientes.",
  "backups:restore": "Quem tiver isto sobrescreve sentenças no TOTVS RM do cliente.",
}

const BY_ACTION: Record<string, string> = {
  delete: "Quem tiver isto apaga registros.",
  restore: "Quem tiver isto traz de volta registros, sobrescrevendo o que existe.",
  revoke: "Quem tiver isto encerra acessos de outras pessoas na hora.",
  reveal: "Quem tiver isto vê senhas e segredos guardados.",
  write: "Quem tiver isto grava em um sistema externo.",
}

export function permissionRisk(resource: string, action: string): string | null {
  return BY_KEY[`${resource}:${action}`] ?? BY_ACTION[action] ?? null
}
