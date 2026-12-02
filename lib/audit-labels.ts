/** Human labels for AuditLog actions — kept dependency-free (no Prisma/service imports) so it can
 *  be imported from client components (e.g. notification-detail-dialog.tsx) without dragging
 *  server-only code (nodemailer, etc.) into the browser bundle. */
export const ACTION_LABELS: Record<string, string> = {
  CREATE: "criou",
  UPDATE: "atualizou",
  DELETE: "excluiu",
  RESTORE: "restaurou",
  BULK_DELETE: "excluiu em massa",
  BULK_UPDATE: "editou em massa",
  BULK_RESTORE: "restaurou em massa",
  RESTORE_ERROR: "falhou ao restaurar",
  ACTIVATE: "ativou",
  DEACTIVATE: "desativou",
  IMPORT_STANDARD_SENTENCES: "importou sentenças padrões para",
  MOVE: "moveu",
  RESCHEDULE: "reagendou",
  LOG_TIME: "apontou horas em",
  SEND_REPORT: "enviou o relatório de demandas da regra",
  REVOKE: "revogou",
  ROTATE: "gerou um novo link para",
  RENEW: "alterou a validade de",
  TEST_CONNECTION: "testou a conexão de",
  SYNC: "sincronizou",
};
