/**
 * Consulta SQL the client registers once in RM (Gestão › Consultas SQL) so the integration can see
 * which profiles the TBC user has in each system/coligada. Menu accesses themselves are NOT read by
 * SQL: RM stores them in GAUTZMENU by internal TAGMENU ids (encoded, and renumbered between
 * releases), so those are compared from the "Relatório de permissões dos perfis" PDF instead.
 *
 * The SQL text is not kept here: it is built from the data dictionary and the table relationships
 * registry (lib/tbc-permission/sql-builder.ts). The code is chosen per client (see
 * suggestPermissionSentenceCode), following the RB.PS.IM.NNN sequence of the consultas already in RM.
 */
export const PERMISSION_SENTENCE = {
  /** Registered under the Educacional application, coligada 0 (global). */
  codColigada: 0,
  codSistema: "S",
  title: "Rubeus - Perfis do usuário TBC",
} as const
